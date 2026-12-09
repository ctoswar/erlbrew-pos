import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../legal/legal_documents.dart';
import '../models/app_models.dart';
import '../services/firebase_auth_service.dart';
import '../utils/auth_error_message.dart';
import '../utils/password_policy.dart';
import '../utils/username_policy.dart';
import '../services/pos_api_service.dart';
import '../theme/app_theme.dart';
import '../widgets/brand_mark.dart';
import '../widgets/fade_slide_in.dart';
import '../widgets/luxury_button.dart';
import '../widgets/page_transitions.dart';
import 'legal_screen.dart';
import 'login_screen.dart';

class SignupScreen extends StatefulWidget {
  const SignupScreen({super.key});

  @override
  State<SignupScreen> createState() => _SignupScreenState();
}

class _SignupScreenState extends State<SignupScreen> {
  final _formKey = GlobalKey<FormState>();
  final _firstNameController = TextEditingController();
  final _lastNameController = TextEditingController();
  final _usernameController = TextEditingController();
  final _emailController = TextEditingController();
  final _phoneController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscure = true;
  bool _loading = false;
  bool _useSmsVerification = false;
  // Mirrors the password field so the live requirements checklist can
  // tick rules off as the user types.
  String _password = '';
  // True once the user hand-edits the username — after that their choice
  // is respected and the auto-suggestion stops overwriting it.
  bool _usernameTouched = false;
  bool _agreedToTerms = false;
  bool _consentError = false;

  // Gesture recognizers for the tappable legal links in the consent row.
  late final TapGestureRecognizer _termsLink = TapGestureRecognizer()
    ..onTap = () => LegalScreen.show(context, doc: LegalDoc.terms);
  late final TapGestureRecognizer _privacyLink = TapGestureRecognizer()
    ..onTap = () => LegalScreen.show(context, doc: LegalDoc.privacy);

  String _normalizedPhone(String value) {
    var phone = value.replaceAll(RegExp(r'[^0-9]'), '');
    if (phone.startsWith('63')) phone = phone.substring(2);
    if (phone.startsWith('0')) phone = phone.substring(1);
    return '+63$phone';
  }

  Future<bool> _verifyPhoneOtp() async {
    final firebase = FirebaseAuthService.instance;
    ConfirmationResult confirmation;
    try {
      confirmation = await firebase.sendPhoneOtp(
        _normalizedPhone(_phoneController.text),
      );
    } on FirebaseAuthException catch (error) {
      if (error.code != 'quota-exceeded' &&
          error.code != 'too-many-requests' &&
          error.code != 'invalid-app-credential' &&
          error.code != 'captcha-check-failed') {
        rethrow;
      }
      if (!mounted) return false;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'SMS verification is temporarily unavailable. We will verify your email instead.',
          ),
        ),
      );
      return true;
    }
    if (!mounted) return false;

    final codeController = TextEditingController();
    final code = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Verify your mobile number'),
        content: TextField(
          controller: codeController,
          autofocus: true,
          keyboardType: TextInputType.number,
          maxLength: 6,
          decoration: const InputDecoration(
            labelText: 'SMS verification code',
            hintText: '123456',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(
              codeController.text.trim(),
            ),
            child: const Text('Verify'),
          ),
        ],
      ),
    );
    codeController.dispose();
    if (code == null || code.length != 6) return false;

    await confirmation.confirm(code);
    await firebase.signOut();
    return true;
  }

  @override
  void dispose() {
    _firstNameController.dispose();
    _lastNameController.dispose();
    _usernameController.dispose();
    _emailController.dispose();
    _phoneController.dispose();
    _passwordController.dispose();
    _termsLink.dispose();
    _privacyLink.dispose();
    super.dispose();
  }

  /// Keeps the username suggestion in sync with the names while the user
  /// has not hand-edited it: "Jan" + "Dela Cruz" → "jandelacruz".
  void _maybeSuggestUsername() {
    if (_usernameTouched) return;
    final suggested = UsernamePolicy.suggest(
      _firstNameController.text,
      _lastNameController.text,
    );
    if (suggested != _usernameController.text) {
      setState(() => _usernameController.text = suggested);
    }
  }

  void _handleSignup() async {
    if (!_formKey.currentState!.validate()) return;
    if (!_agreedToTerms) {
      setState(() => _consentError = true);
      return;
    }
    setState(() => _loading = true);

    try {
      final phoneVerified =
          _useSmsVerification ? await _verifyPhoneOtp() : true;
      if (!phoneVerified) return;

      final firstName = _firstNameController.text.trim();
      final lastName = _lastNameController.text.trim();
      final displayName = '$firstName $lastName'.trim();
      final username = _usernameController.text.trim().toLowerCase();
      final email = _emailController.text.trim();
      final phone = _normalizedPhone(_phoneController.text);

      final firebase = FirebaseAuthService.instance;
      AppUser firebaseUser;
      try {
        firebaseUser = await firebase.signUp(
          name: displayName,
          email: email,
          phone: phone,
          password: _passwordController.text,
        );
      } on FirebaseAuthException catch (error) {
        if (error.code != 'email-already-in-use') rethrow;
        firebaseUser = await firebase.signInWithEmailPassword(
          email: email,
          password: _passwordController.text,
          isAdmin: false,
        );
      }
      await firebase.sendEmailVerification();

      final posService = PosApiService.instance;
      await posService.register(
        phone: phone,
        name: displayName,
        firstName: firstName,
        lastName: lastName,
        username: username,
        email: email,
        password: _passwordController.text,
      );

      // Bind the Firebase uid → customer row so order notifications reach
      // this account's in-app inbox later. Best-effort — never blocks the
      // registration flow, and the binding is refreshed at the next sign-in.
      try {
        final idToken = await firebase.getIdToken();
        if (idToken != null && idToken.isNotEmpty) {
          await posService.linkFirebaseAccount(idToken);
        }
      } catch (_) {
        // Notifications are a bonus, not a signup requirement.
      }

      if (!mounted) return;
      await showDialog<void>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: const Text('Verify your email'),
          content: Text(
            'We sent a verification link to ${firebaseUser.email}. Open it before logging in.',
          ),
          actions: [
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: const Text('Go to Login'),
            ),
          ],
        ),
      );
      await firebase.signOut();
      Navigator.of(context).pushReplacement(
        fadeThrough(const LoginScreen()),
      );
    } on PosApiServiceException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    } on FirebaseAuthException catch (error) {
      if (!mounted) return;
      if (error.code == 'invalid-credential' ||
          error.code == 'wrong-password') {
        try {
          await FirebaseAuthService.instance.sendPasswordResetEmail(
            _emailController.text,
          );
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text(
                'This email already has an account. A password reset link was sent.',
              ),
            ),
          );
          return;
        } on FirebaseAuthException {
          // Fall through to the standard error message if reset delivery fails.
        }
      }
      final message = switch (error.code) {
        'invalid-phone-number' => 'Enter a valid phone number in +63 format.',
        'invalid-app-credential' ||
        'captcha-check-failed' =>
          'The reCAPTCHA check failed. Refresh the page and try again.',
        'quota-exceeded' => 'Firebase SMS quota has been reached for today.',
        'operation-not-allowed' =>
          'Phone or email sign-in is not enabled in Firebase.',
        'too-many-requests' =>
          'Too many attempts. Please wait before requesting another code.',
        'email-already-in-use' => 'This email already has a Firebase account.',
        'firebase-init-failed' => error.message?.isNotEmpty == true
            ? error.message!
            : 'This browser blocked the sign-in service. Open the page in a '
                'normal (non-private) browser tab and try again.',
        'invalid-credential' ||
        'wrong-password' =>
          'This email already has an account, but the password does not match. Use Log In and Forgot password.',
        _ => 'Firebase signup failed (${error.code}). ${error.message ?? ''}',
      };
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(message)),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          duration: const Duration(seconds: 8),
          content: Text(friendlyAuthError(error,
              fallback: 'Something went wrong while creating your account.')),
        ),
      );
    } finally {
      if (mounted) {
        setState(() => _loading = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      appBar: AppBar(
        title: const Text('Join Erlbrew'),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 8),
          child: FadeSlideIn(
            child: Form(
              key: _formKey,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const SizedBox(height: 4),
                  const Center(child: BrandMark(width: 108)),
                  const SizedBox(height: 26),
                  Text(
                    'Make every cup count.',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.displayMedium,
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Create your account to collect points, discover rewards, and keep your pickup history close.',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: palette.mutedInk,
                      fontSize: 13.5,
                      height: 1.45,
                    ),
                  ),
                  const SizedBox(height: 28),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: TextFormField(
                          controller: _firstNameController,
                          textCapitalization: TextCapitalization.words,
                          decoration: const InputDecoration(
                            labelText: 'First name',
                            prefixIcon: Icon(Icons.person_outline, size: 20),
                          ),
                          onChanged: (_) => _maybeSuggestUsername(),
                          validator: (v) => (v == null || v.trim().isEmpty)
                              ? 'Enter your first name'
                              : null,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextFormField(
                          controller: _lastNameController,
                          textCapitalization: TextCapitalization.words,
                          decoration: const InputDecoration(
                            labelText: 'Last name',
                          ),
                          onChanged: (_) => _maybeSuggestUsername(),
                          validator: (v) => (v == null || v.trim().isEmpty)
                              ? 'Enter your last name'
                              : null,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 22),
                  TextFormField(
                    controller: _usernameController,
                    decoration: const InputDecoration(
                      labelText: 'Username',
                      prefixIcon: Icon(Icons.alternate_email, size: 20),
                      helperText:
                          'Your public handle — letters, numbers, underscores.',
                    ),
                    onChanged: (v) {
                      _usernameTouched = true;
                      setState(() {});
                    },
                    validator: UsernamePolicy.validate,
                  ),
                  const SizedBox(height: 22),
                  TextFormField(
                    controller: _emailController,
                    keyboardType: TextInputType.emailAddress,
                    decoration: const InputDecoration(
                      labelText: 'Email',
                      prefixIcon: Icon(Icons.mail_outline, size: 20),
                    ),
                    validator: (v) {
                      if (v == null || v.trim().isEmpty) {
                        return 'Enter your email';
                      }
                      if (!v.contains('@')) return 'Enter a valid email';
                      return null;
                    },
                  ),
                  const SizedBox(height: 22),
                  TextFormField(
                    controller: _phoneController,
                    keyboardType: TextInputType.phone,
                    decoration: const InputDecoration(
                      labelText: 'Mobile Number',
                      prefixText: '+63 ',
                      hintText: '917 123 4567',
                      prefixIcon: Icon(Icons.phone_outlined, size: 20),
                    ),
                    validator: (v) => (v == null ||
                            v.replaceAll(RegExp(r'[^0-9]'), '').length < 9)
                        ? 'Enter a valid mobile number'
                        : null,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'We will send a verification link to your email after signup.',
                    style: TextStyle(
                      color: palette.mutedInk,
                      fontSize: 12,
                    ),
                  ),
                  SwitchListTile.adaptive(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Verify by SMS instead'),
                    subtitle: const Text(
                        'Requires Firebase Phone Auth and reCAPTCHA.'),
                    value: _useSmsVerification,
                    onChanged: (value) =>
                        setState(() => _useSmsVerification = value),
                  ),
                  const SizedBox(height: 22),
                  TextFormField(
                    controller: _passwordController,
                    obscureText: _obscure,
                    decoration: InputDecoration(
                      labelText: 'Password',
                      prefixIcon: const Icon(Icons.lock_outline, size: 20),
                      suffixIcon: IconButton(
                        icon: Icon(
                          _obscure
                              ? Icons.visibility_outlined
                              : Icons.visibility_off_outlined,
                          size: 20,
                        ),
                        onPressed: () => setState(() => _obscure = !_obscure),
                      ),
                    ),
                    onChanged: (v) => setState(() => _password = v),
                    // Same policy the POS server enforces on
                    // POST /api/customers/register.
                    validator: PasswordPolicy.validate,
                  ),
                  _PasswordChecklist(password: _password),
                  const SizedBox(height: 22),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Checkbox(
                        value: _agreedToTerms,
                        onChanged: (v) => setState(() {
                          _agreedToTerms = v ?? false;
                          if (_agreedToTerms) _consentError = false;
                        }),
                      ),
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.only(top: 12),
                          child: Text.rich(
                            TextSpan(
                              style: TextStyle(
                                color: palette.mutedInk,
                                fontSize: 12.5,
                                height: 1.4,
                              ),
                              children: [
                                const TextSpan(text: 'I agree to the '),
                                TextSpan(
                                  text: 'Terms of Service',
                                  style: TextStyle(
                                    color: palette.positive,
                                    fontWeight: FontWeight.w700,
                                    decoration: TextDecoration.underline,
                                  ),
                                  recognizer: _termsLink,
                                ),
                                const TextSpan(text: ' and the '),
                                TextSpan(
                                  text: 'Privacy Policy',
                                  style: TextStyle(
                                    color: palette.positive,
                                    fontWeight: FontWeight.w700,
                                    decoration: TextDecoration.underline,
                                  ),
                                  recognizer: _privacyLink,
                                ),
                                const TextSpan(text: ' (including cookies).'),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  if (_consentError)
                    Padding(
                      padding: const EdgeInsets.only(top: 6, left: 16),
                      child: Text(
                        'Please agree to the Terms and Privacy Policy to create your account.',
                        style: TextStyle(color: palette.negative, fontSize: 12),
                      ),
                    ),
                  const SizedBox(height: 26),
                  LuxuryButton(
                    label: 'Create Account',
                    loading: _loading,
                    onPressed: _handleSignup,
                  ),
                  const SizedBox(height: 24),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Live password-policy checklist under the signup password field —
/// each rule ticks off with a matcha check as the user's typing
/// satisfies it, so mistakes are fixed before validation ever runs.
class _PasswordChecklist extends StatelessWidget {
  final String password;

  const _PasswordChecklist({required this.password});

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final (text, met) in PasswordPolicy.requirements(password))
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Row(
                children: [
                  AnimatedContainer(
                    duration: const Duration(milliseconds: 220),
                    curve: Curves.easeOutCubic,
                    width: 17,
                    height: 17,
                    decoration: BoxDecoration(
                      color: met
                          ? palette.positive
                          : palette.outline.withValues(alpha: 0),
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: met
                            ? palette.positive
                            : palette.mutedInk.withValues(alpha: 0.45),
                        width: 1.4,
                      ),
                    ),
                    child: met
                        ? Icon(
                            Icons.check_rounded,
                            size: 11,
                            color: palette.onDarkSurface,
                          )
                        : const SizedBox.shrink(),
                  ),
                  const SizedBox(width: 8),
                  AnimatedDefaultTextStyle(
                    duration: const Duration(milliseconds: 220),
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: met ? FontWeight.w600 : FontWeight.w400,
                      color: met ? palette.positive : palette.mutedInk,
                    ),
                    child: Text(text),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
