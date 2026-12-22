# syntax=docker/dockerfile:1.7

# "skip" leaves out the type check and the tests, for a second bundle of the same commit.
ARG CHECKS=run

FROM node:20-bookworm-slim AS deps

WORKDIR /app

COPY package*.json ./
RUN npm ci --include=dev \
	&& test -x node_modules/.bin/vite

FROM deps AS source

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY index.html ./
COPY vite.config.ts svelte.config.js vitest.setup.ts ./
COPY tsconfig*.json ./
COPY contracts ./contracts
COPY public ./public
COPY src ./src
COPY scripts ./scripts
COPY tests/e2e/fixtures ./tests/e2e/fixtures
COPY tests/fixtures ./tests/fixtures
RUN npm run generate

# Docker runs these two and the build side by side.
FROM source AS check
RUN npm run check && touch /passed

FROM source AS test
RUN npm run test:run && touch /passed

FROM scratch AS checks-run
COPY --from=check /passed /check
COPY --from=test /passed /test

FROM scratch AS checks-skip

FROM checks-${CHECKS} AS checks

FROM source AS build

ARG BUILD_SCRIPT=build:prod
ARG FRONTEND_CONFIG_FINGERPRINT=local
ARG APP_BUILD_VERSION=local
RUN --mount=type=secret,id=sentry_auth_token --mount=type=secret,id=sentry_org \
    printf '%s' "${FRONTEND_CONFIG_FINGERPRINT}" > /tmp/frontend-config-fingerprint && \
    SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token 2>/dev/null || true)" \
    SENTRY_ORG="$(cat /run/secrets/sentry_org 2>/dev/null || true)" npm run "bundle:${BUILD_SCRIPT#build:}"

FROM alpine:3.20 AS shell-files

WORKDIR /var/www/html/umamoe

ARG APP_BUILD_VERSION=local
ARG APP_BUILD_COMMIT=local
ARG APP_BUILD_ENVIRONMENT=local
ARG APP_BUILD_TIME=

# No bundle without passed checks.
COPY --from=checks / /tmp/checks/
COPY --from=build /app/dist/ ./
RUN set -eu; \
	rm -rf assets; \
	build_time="${APP_BUILD_TIME:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"; \
	printf '{\n  "version": "%s",\n  "commit": "%s",\n  "environment": "%s",\n  "builtAt": "%s"\n}\n' \
		"$APP_BUILD_VERSION" \
		"$APP_BUILD_COMMIT" \
		"$APP_BUILD_ENVIRONMENT" \
		"$build_time" > version.json; \
	find . -name '*.html' -type f -exec sed -i "s|<meta name=\"app-build-version\" content=\"[^\"]*\"[^>]*>|<meta name=\"app-build-version\" content=\"$APP_BUILD_VERSION\">|" {} \;

FROM scratch AS shell

COPY --from=shell-files /var/www/html/umamoe/ /var/www/html/umamoe/
