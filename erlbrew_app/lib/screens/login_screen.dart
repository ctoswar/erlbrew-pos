import 'package:flutter/material.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_svg/flutter_svg.dart';
import '../models/app_models.dart';
import '../services/firebase_auth_service.dart';
import '../utils/auth_error_message.dart';
import '../services/pos_api_service.dart';
import '../services/session_service.dart';
import '../theme/app_theme.dart';
import '../widgets/brand_mark.dart';
import '../widgets/fade_slide_in.dart';
import '../widgets/luxury_button.dart';
import '../widgets/page_transitions.dart';
import 'admin/admin_home_shell.dart' deferred as admin_shell;
import 'home_shell.dart';
import 'signup_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscure = true;
  bool _loading = false;
  bool _isAdmin = false;
  bool _keepSignedIn = false;

  @override
  void initState() {
    super.initState();
    _loadRememberDefault();
  }

  /// Pre-tick the checkbox to match the visitor's last successful
  /// "Keep me signed in" choice (first visit comes up unticked).
  Future<void> _loadRememberDefault() async {
    final remembered = await SessionService.instance.rememberMeDefault();
    if (mounted) setState(() => _keepSignedIn = remembered);
  }

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _sendPasswordResetEmail(String email) async {
    final trimmedEmail = email.trim();

    if (trimmedEmail.isEmpty || !trimmedEmail.contains('@')) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content: Text('Enter a valid email to reset your password.')),
      );
      return;
    }

    try {
      await FirebaseAuthService.instance.sendPasswordResetEmail(trimmedEmail);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content: Text('Password reset link sent. Check your inbox.')),
      );
    } on FirebaseAuthException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message ?? 'Unable to send reset link.')),
      );
    }
  }

  Future<void> _handleForgotPassword() async {
    final palette = context.palette;
    final controller =
        TextEditingController(text: _emailController.text.trim());

    await showDialog<void>(
      context: context,
      barrierDismissible: true,
      builder: (dialogContext) {
        return Dialog(
          insetPadding: const EdgeInsets.symmetric(horizontal: 24),
          backgroundColor: Colors.transparent,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 220),
            padding: const EdgeInsets.fromLTRB(22, 20, 22, 18),
            decoration: BoxDecoration(
              color: palette.raisedSurface,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: palette.outline, width: 1.2),
              boxShadow: [
                BoxShadow(
                  color: palette.ink.withValues(alpha: 0.08),
                  blurRadius: 28,
                  offset: const Offset(0, 14),
                ),
              ],
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: palette.accentSoft,
                        shape: BoxShape.circle,
                      ),
                      child: Icon(
                        Icons.lock_reset_rounded,
                        color: palette.accentStrong,
                        size: 22,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        'Reset Password',
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 18),
                Text(
                  'Enter your email address and we will send you a secure reset link.',
                  style: TextStyle(
                    color: palette.mutedInk,
                    fontSize: 14,
                    height: 1.5,
                  ),
                ),
                const SizedBox(height: 18),
                TextField(
                  controller: controller,
                  keyboardType: TextInputType.emailAddress,
                  autofocus: true,
                  decoration: InputDecoration(
                    labelText: 'Email',
                    hintText: 'you@example.com',
                    filled: true,
                    fillColor: palette.raisedSurface,
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14),
                      borderSide: BorderSide(color: palette.outline),
                    ),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14),
                      borderSide: BorderSide(color: palette.outline),
                    ),
                    focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14),
                      borderSide:
                          BorderSide(color: palette.accentStrong, width: 1.5),
                    ),
                    contentPadding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 14,
                    ),
                  ),
                ),
                const SizedBox(height: 18),
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    TextButton(
                      onPressed: () => Navigator.of(dialogContext).pop(),
                      style: TextButton.styleFrom(
                        foregroundColor: palette.ink,
                      ),
                      child: const Text('Cancel'),
                    ),
                    const SizedBox(width: 8),
                    TextButton(
                      onPressed: () async {
                        final email = controller.text;
                        Navigator.of(dialogContext).pop();
                        await _sendPasswordResetEmail(email);
                      },
                      style: TextButton.styleFrom(
                        backgroundColor: palette.ink,
                        foregroundColor: palette.accent,
                        padding: const EdgeInsets.symmetric(
                            horizontal: 18, vertical: 10),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      child: const Text('Send'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Future<void> _handleResendVerification() async {
    final email = _emailController.text.trim();
    final password = _passwordController.text;
    if (email.isEmpty || !email.contains('@') || password.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter your email and password first.')),
      );
      return;
    }

    try {
      final firebase = FirebaseAuthService.instance;
      await firebase.signInWithEmailPassword(
        email: email,
        password: password,
        isAdmin: false,
      );
      await firebase.sendEmailVerification();
      await firebase.signOut();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content: Text('Verification email sent. Check your inbox.')),
      );
    } on FirebaseAuthException catch (error) {
      if (!mounted) return;
      final message =
          error.code == 'wrong-password' || error.code == 'invalid-credential'
              ? 'The password is incorrect. Use Forgot password first.'
              : error.message ?? 'Unable to send verification email.';
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(message)),
      );
    }
  }

  /// "Keep me signed in" checkbox row — shown for both customer and staff
  /// sign-in. Ticking it records the session opt-in once sign-in succeeds;
  /// the next launch then skips this screen entirely.
  Widget _buildKeepSignedInRow() {
    return InkWell(
      onTap: _loading
          ? null
          : () => setState(() => _keepSignedIn = !_keepSignedIn),
      borderRadius: BorderRadius.circular(10),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(
          children: [
            SizedBox(
              height: 24,
              width: 24,
              child: Checkbox(
                value: _keepSignedIn,
                onChanged: _loading
                    ? null
                    : (v) => setState(() => _keepSignedIn = v ?? false),
                activeColor: Theme.of(context).colorScheme.secondary,
                materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
            ),
            const SizedBox(width: 6),
            Text(
              'Keep me signed in',
              style: TextStyle(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
                fontSize: 13,
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// Hands the Firebase ID token to the POS server so it binds the signed-in
  /// Firebase uid to the customer row — that binding is what lets order
  /// notifications land in the app's in-app inbox. Best-effort and idempotent;
  /// a failed binding simply retries at the next sign-in.
  void _linkFirebaseForNotifications() {
    () async {
      try {
        final idToken = await FirebaseAuthService.instance.getIdToken();
        if (idToken == null || idToken.isEmpty) return;
        await PosApiService.instance.linkFirebaseAccount(idToken);
      } catch (_) {
        // Notifications are a bonus — never a login blocker.
      }
    }();
  }

  void _handleLogin() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _loading = true);

    try {
      if (_isAdmin) {
        final firebase = FirebaseAuthService.instance;
        await firebase.signInWithEmailPassword(
          email: _emailController.text.trim(),
          password: _passwordController.text,
          isAdmin: true,
        );
        final idToken = await firebase.getIdToken();
        if (idToken == null || idToken.isEmpty) {
          throw PosApiServiceException(
              'Unable to create a secure staff session.');
        }
        await PosApiService.instance.firebaseStaffLogin(idToken);
      } else {
        final firebase = FirebaseAuthService.instance;
        AppUser customer;
        try {
          await firebase.signInWithEmailPassword(
            email: _emailController.text.trim(),
            password: _passwordController.text,
            isAdmin: false,
          );
          if (!await firebase.isEmailVerified()) {
            await firebase.sendEmailVerification();
            await firebase.signOut();
            throw FirebaseAuthException(
              code: 'email-not-verified',
              message: 'Verify your email before signing in.',
            );
          }
          final idToken = await firebase.getIdToken();
          if (idToken == null || idToken.isEmpty) {
            throw PosApiServiceException(
              'Unable to create a secure customer session.',
            );
          }
          customer =
              await PosApiService.instance.firebaseCustomerLogin(idToken);
        } on FirebaseAuthException catch (error) {
          if (error.code == 'user-not-found' ||
              error.code == 'wrong-password' ||
              error.code == 'invalid-credential') {
            customer = await PosApiService.instance.login(
              email: _emailController.text,
              password: _passwordController.text,
            );
          } else {
            rethrow;
          }
        }
        MockData.currentUser = customer;
        // Bind the Firebase uid → customer row (enables in-app order
        // notifications); best-effort, see the helper.
        _linkFirebaseForNotifications();
      }

      // Remember me: persist the checkbox decision only now that sign-in
      // fully succeeded (Firebase session + POS session both established).
      // Checked → auto-login on the next launch; unchecked → make sure no
      // remembered state survives.
      try {
        await SessionService.instance.persistDecision(_keepSignedIn, _isAdmin);
      } catch (_) {
        // Best effort — never block a successful sign-in on this.
      }

      if (!mounted) return;
      await _openShell();
    } on PosApiServiceException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    } on FirebaseAuthException catch (error) {
      if (!mounted) return;
      final message = switch (error.code) {
        'invalid-email' => 'Enter a valid Firebase account email.',
        'user-not-found' ||
        'wrong-password' ||
        'invalid-credential' =>
          'The staff email or password is incorrect.',
        'user-disabled' => 'This Firebase staff account is disabled.',
        'too-many-requests' =>
          'Too many sign-in attempts. Please wait and try again.',
        'network-request-failed' =>
          'Unable to reach Firebase. Check the internet connection.',
        'firebase-init-failed' => error.message?.isNotEmpty == true
            ? error.message!
            : 'This browser blocked the sign-in service. Open the page in a '
                'normal (non-private) browser tab and try again.',
        'email-not-verified' =>
          'Verify the link in your email before signing in. We sent another link.',
        'not-admin' => 'This Firebase account does not have staff access.',
        _ => 'Firebase sign-in failed. Check the staff account configuration.',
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
              fallback: 'Something went wrong while signing in.')),
        ),
      );
    } finally {
      if (mounted) {
        setState(() => _loading = false);
      }
    }
  }

  /// Opens the shell that matches the signed-in role. The staff/admin bundle
  /// (QR scanner, reports, charts) is a deferred library, so customers never
  /// download it and staff pay for it once, on first staff sign-in.
  Future<void> _openShell() async {
    if (!_isAdmin) {
      Navigator.of(context).pushReplacement(fadeThrough(const HomeShell()));
      return;
    }
    await admin_shell.loadLibrary();
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      fadeThrough(admin_shell.AdminHomeShell()),
    );
  }

  /// Google sign-in for both the customer and staff tabs. The Firebase user
  /// comes back verified (Google emails always are); the POS exchange then
  /// links by email — existing customers just work, while a brand-new
  /// Google account gets pointed at signup.
  Future<void> _handleGoogleLogin() async {
    setState(() => _loading = true);
    final firebase = FirebaseAuthService.instance;
    try {
      await firebase.signInWithGoogle(isAdmin: _isAdmin);
      final idToken = await firebase.getIdToken();
      if (idToken == null || idToken.isEmpty) {
        throw PosApiServiceException('Unable to create a secure session.');
      }
      if (_isAdmin) {
        await PosApiService.instance.firebaseStaffLogin(idToken);
      } else {
        try {
          final customer = await PosApiService.instance
              .firebaseCustomerLogin(idToken, autoProvision: true);
          MockData.currentUser = customer;
          // Same notification binding as the password flow (idempotent).
          _linkFirebaseForNotifications();
        } on PosApiServiceException catch (error) {
          if (error.message.contains('Customer profile not found')) {
            // Server predates auto-provisioning — keep the old guidance.
            await firebase.signOut();
            throw PosApiServiceException(
              'No Erlbrew account is linked to that Google email yet. '
              'Sign up with the same email first — after that, Google '
              'sign-in links automatically.',
            );
          }
          rethrow;
        }
      }

      // Remember me: same opt-in contract as the email/password flow —
      // persist only once the whole sign-in chain succeeded.
      try {
        await SessionService.instance.persistDecision(_keepSignedIn, _isAdmin);
      } catch (_) {
        // Best effort — never block a successful sign-in on this.
      }

      if (!mounted) return;
      await _openShell();
    } on FirebaseAuthException catch (error) {
      if (!mounted) return;
      final message = switch (error.code) {
        // User closed the picker/popup — not an error worth a snackbar.
        'google-signin-cancelled' ||
        'popup-closed-by-user' ||
        'cancelled-popup-request' =>
          null,
        'popup-blocked' => 'The browser blocked the Google popup. Allow '
            'popups for this site and try again.',
        'account-exists-with-different-credential' =>
          'This email already uses another sign-in method. Sign in with '
              'email and password first.',
        'customer-only' => 'This Google account is a staff account — switch '
            'to the Admin tab to sign in.',
        'network-request-failed' =>
          'Unable to reach Google. Check the internet connection.',
        'not-admin' => 'This Google account does not have staff access.',
        _ => 'Google sign-in failed. Check the account configuration.',
      };
      if (message != null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(message)),
        );
      }
    } on PosApiServiceException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          duration: const Duration(seconds: 8),
          content: Text(friendlyAuthError(error,
              fallback: 'Something went wrong with Google sign-in.')),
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
      body: SafeArea(
        bottom: false,
        child: SingleChildScrollView(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 620),
              child: Column(
                children: [
                  FadeSlideIn(child: _HeroPanel(isAdmin: _isAdmin)),
                  Transform.translate(
                    offset: const Offset(0, -30),
                    child: FadeSlideIn(
                      delay: const Duration(milliseconds: 160),
                      child: Container(
                        margin: const EdgeInsets.symmetric(horizontal: 22),
                        padding: const EdgeInsets.fromLTRB(24, 26, 24, 24),
                        decoration: BoxDecoration(
                          color: palette.raisedSurface,
                          borderRadius: BorderRadius.circular(30),
                          border: Border.all(color: palette.outline),
                          boxShadow: [
                            BoxShadow(
                              color: palette.ink.withValues(alpha: 0.08),
                              blurRadius: 28,
                              offset: const Offset(0, 14),
                            ),
                          ],
                        ),
                        child: Form(
                          key: _formKey,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Text(
                                _isAdmin ? 'Staff Sign In' : 'Welcome back',
                                textAlign: TextAlign.center,
                                style:
                                    Theme.of(context).textTheme.displayMedium,
                              ),
                              const SizedBox(height: 6),
                              Text(
                                _isAdmin
                                    ? 'Manage orders, rewards, and customers'
                                    : 'Log in to track your points and pickups',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  color: palette.mutedInk,
                                  fontSize: 13.5,
                                ),
                              ),
                              const SizedBox(height: 24),
                              _RoleToggle(
                                isAdmin: _isAdmin,
                                onChanged: (v) => setState(() => _isAdmin = v),
                              ),
                              const SizedBox(height: 28),
                              TextFormField(
                                controller: _emailController,
                                keyboardType: TextInputType.emailAddress,
                                decoration: InputDecoration(
                                  labelText: _isAdmin
                                      ? 'Staff Email'
                                      : 'Email Address',
                                  hintText: 'name@example.com',
                                  prefixIcon: const Icon(
                                    Icons.email_outlined,
                                    size: 20,
                                  ),
                                ),
                                validator: (v) {
                                  if (v == null || v.trim().isEmpty) {
                                    return _isAdmin
                                        ? 'Enter your staff email'
                                        : 'Enter your email address';
                                  }
                                  if (_isAdmin &&
                                      !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')
                                          .hasMatch(v.trim())) {
                                    return 'Enter a valid staff email';
                                  }
                                  return null;
                                },
                              ),
                              const SizedBox(height: 22),
                              TextFormField(
                                controller: _passwordController,
                                obscureText: _obscure,
                                decoration: InputDecoration(
                                  labelText: 'Password',
                                  prefixIcon:
                                      const Icon(Icons.lock_outline, size: 20),
                                  suffixIcon: IconButton(
                                    icon: Icon(
                                      _obscure
                                          ? Icons.visibility_outlined
                                          : Icons.visibility_off_outlined,
                                      size: 20,
                                    ),
                                    onPressed: () =>
                                        setState(() => _obscure = !_obscure),
                                  ),
                                ),
                                validator: (v) {
                                  // No length gate here — the 8+ character
                                  // rule (PasswordPolicy) applies to account
                                  // creation only, so existing customers with
                                  // shorter passwords can still sign in.
                                  if (v == null || v.isEmpty) {
                                    return 'Enter your password';
                                  }
                                  return null;
                                },
                              ),
                              const SizedBox(height: 4),
                              _buildKeepSignedInRow(),
                              const SizedBox(height: 2),
                              if (!_isAdmin)
                                Wrap(
                                  alignment: WrapAlignment.end,
                                  children: [
                                    TextButton(
                                      onPressed: _handleResendVerification,
                                      child: Text(
                                        'Resend verification',
                                        style: TextStyle(
                                          color: palette.positive,
                                        ),
                                      ),
                                    ),
                                    TextButton(
                                      onPressed: _handleForgotPassword,
                                      child: Text(
                                        'Forgot password?',
                                        style: TextStyle(
                                          color: palette.accentStrong,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              SizedBox(height: _isAdmin ? 18 : 8),
                              LuxuryButton(
                                label: _isAdmin ? 'Enter Dashboard' : 'Log In',
                                loading: _loading,
                                onPressed: _handleLogin,
                              ),
                              const SizedBox(height: 16),
                              Row(
                                children: [
                                  Expanded(
                                    child: Divider(color: palette.outline),
                                  ),
                                  Padding(
                                    padding:
                                        EdgeInsets.symmetric(horizontal: 12),
                                    child: Text(
                                      'or',
                                      style: TextStyle(
                                        color: palette.mutedInk,
                                        fontSize: 12,
                                      ),
                                    ),
                                  ),
                                  Expanded(
                                    child: Divider(color: palette.outline),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 14),
                              _GoogleSignInButton(
                                label: _isAdmin
                                    ? 'Continue with Google'
                                    : 'Sign in with Google',
                                onPressed: _loading ? null : _handleGoogleLogin,
                              ),
                              const SizedBox(height: 22),
                              if (!_isAdmin)
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Text(
                                      "Don't have an account?",
                                      style: TextStyle(
                                        color: palette.mutedInk,
                                        fontSize: 13.5,
                                      ),
                                    ),
                                    TextButton(
                                      onPressed: () {
                                        Navigator.of(context).push(
                                          MaterialPageRoute(
                                              builder: (_) =>
                                                  const SignupScreen()),
                                        );
                                      },
                                      child: Text(
                                        'Sign Up',
                                        style: TextStyle(
                                          color: palette.accentStrong,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The dark hero panel behind the logo — gives the login screen the
/// "boutique storefront" feel instead of a plain white form.
class _HeroPanel extends StatelessWidget {
  final bool isAdmin;
  const _HeroPanel({required this.isAdmin});

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.only(top: 34, bottom: 66),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: AppColors.onyxGradient,
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        boxShadow: [
          BoxShadow(
            color: palette.ink.withValues(alpha: 0.16),
            blurRadius: 28,
            offset: const Offset(0, 12),
          ),
        ],
        borderRadius: const BorderRadius.only(
          bottomLeft: Radius.circular(36),
          bottomRight: Radius.circular(36),
        ),
      ),
      child: Column(
        children: [
          const BrandMark(width: 168),
          const SizedBox(height: 20),
          AnimatedSwitcher(
            duration: const Duration(milliseconds: 250),
            child: Text(
              isAdmin ? 'STAFF PORTAL' : 'REWARDS & PICKUP',
              key: ValueKey(isAdmin),
              style: TextStyle(
                color: palette.accent,
                fontWeight: FontWeight.w600,
                fontSize: 11.5,
                letterSpacing: 3.2,
              ),
            ),
          ),
          const SizedBox(height: 10),
          Text(
            isAdmin
                ? 'A calm command center for the café team.'
                : 'Good coffee, better rituals.',
            style: TextStyle(
              color: palette.onDarkSurface.withValues(alpha: 0.7),
              fontSize: 13,
              letterSpacing: 0.2,
            ),
          ),
        ],
      ),
    );
  }
}

/// Segmented control the barista/owner uses to switch between the
/// customer login form and the staff/admin one.
class _RoleToggle extends StatelessWidget {
  final bool isAdmin;
  final ValueChanged<bool> onChanged;

  const _RoleToggle({required this.isAdmin, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: palette.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: palette.outline),
      ),
      child: Row(
        children: [
          Expanded(
            child: _RoleOption(
              label: 'Customer',
              icon: Icons.person_outline,
              selected: !isAdmin,
              onTap: () => onChanged(false),
            ),
          ),
          Expanded(
            child: _RoleOption(
              label: 'Admin',
              icon: Icons.admin_panel_settings_outlined,
              selected: isAdmin,
              onTap: () => onChanged(true),
            ),
          ),
        ],
      ),
    );
  }
}

class _RoleOption extends StatelessWidget {
  final String label;
  final IconData icon;
  final bool selected;
  final VoidCallback onTap;

  const _RoleOption({
    required this.label,
    required this.icon,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        padding: const EdgeInsets.symmetric(vertical: 11),
        decoration: BoxDecoration(
          gradient: selected
              ? const LinearGradient(colors: AppColors.espressoGradient)
              : null,
          borderRadius: BorderRadius.circular(10),
          boxShadow: selected
              ? [
                  BoxShadow(
                    color: palette.ink.withValues(alpha: 0.25),
                    blurRadius: 10,
                    offset: const Offset(0, 4),
                  ),
                ]
              : null,
        ),
        alignment: Alignment.center,
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon,
                size: 15, color: selected ? palette.accent : palette.mutedInk),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                fontWeight: FontWeight.w700,
                fontSize: 12.5,
                letterSpacing: 0.3,
                color: selected ? palette.accent : palette.mutedInk,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// White Google sign-in button with the official four-color "G" — matches
/// the cream card without introducing a new asset.
class _GoogleSignInButton extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;

  const _GoogleSignInButton({required this.label, this.onPressed});

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return OutlinedButton(
      onPressed: onPressed,
      style: OutlinedButton.styleFrom(
        foregroundColor: palette.ink,
        backgroundColor: palette.raisedSurface,
        side: BorderSide(color: palette.outline),
        padding: const EdgeInsets.symmetric(vertical: 13),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
        ),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          SvgPicture.string(_googleLogoSvg, width: 18, height: 18),
          const SizedBox(width: 10),
          Text(
            label,
            style: TextStyle(
              fontWeight: FontWeight.w700,
              fontSize: 13.5,
            ),
          ),
        ],
      ),
    );
  }
}

/// The official four-color Google "G" (24x24 viewBox), inlined so the login
/// screen needs no extra asset.
const String _googleLogoSvg = '''
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
  <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/>
  <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/>
  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.31 1 3.26 3.7 1.29 7.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
</svg>
''';
