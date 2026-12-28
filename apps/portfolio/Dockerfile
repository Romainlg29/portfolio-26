# From the repository's root: docker build -f apps/portfolio/Dockerfile .
FROM node:24-alpine AS builder
LABEL stage=builder
WORKDIR /repository
RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/portfolio/package.json apps/portfolio/
RUN pnpm install --frozen-lockfile --filter portfolio

COPY apps/portfolio apps/portfolio
# GitHub as it is now. When it does not answer, the site is built with the last
# activity that .github/workflows/github-activity.yml committed
RUN pnpm --filter portfolio content || echo "GitHub did not answer: its committed activity is used"

# The dogfight's server. Without one the page only offers training
ARG VITE_COMBAT_SERVER=""
RUN VITE_COMBAT_SERVER="$VITE_COMBAT_SERVER" pnpm --filter portfolio build

# Compressed once, at the build: nginx.conf says which is sent to whom
RUN node apps/portfolio/scripts/compress.ts apps/portfolio/dist apps/portfolio/brotli

FROM nginx:1.31.10-alpine@sha256:7fc0fb4af7bf006aeb31aea88069976060f8f0a0a86b667126742cc17f4e31ae AS runtime

COPY --from=builder /repository/apps/portfolio/dist /usr/share/nginx/html
COPY --from=builder /repository/apps/portfolio/brotli /usr/share/nginx/brotli
COPY apps/portfolio/nginx.conf /etc/nginx/nginx.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
