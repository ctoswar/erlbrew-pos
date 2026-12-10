# ── Erlbrew POS Frontend Dockerfile ──────────────────────────────────────────
# Multi-stage: build → serve with nginx

# Stage 1: Build the React app
FROM node:24-alpine AS builder
WORKDIR /app
# Force install the Alpine (musl) native build of rolldown (Vite 8's bundler) —
# npm's optional dep resolution is broken when the lockfile was generated on a
# different platform (Windows/glibc → Alpine/musl). Version is read from the
# installed rolldown so the binding always matches the JS package.
COPY package*.json ./
RUN npm install --legacy-peer-deps \
 && npm install "@rolldown/binding-linux-x64-musl@$(node -p "require('rolldown/package.json').version")" --legacy-peer-deps --no-save
COPY . .
# Pass API URL at build time — leave empty so nginx proxies /api to backend
ARG VITE_API_URL=
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

# Stage 2: Serve with nginx + proxy /api to backend
FROM nginx:alpine
# Remove default nginx config
RUN rm /etc/nginx/conf.d/default.conf
# Install curl for health checks
RUN apk add --no-cache curl

# Copy custom nginx config (proxies /api → erlbw-api:3001)
COPY infra/nginx.conf /etc/nginx/conf.d/erlbrew.conf

# Copy built frontend assets
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 443
CMD ["nginx", "-g", "daemon off;"]