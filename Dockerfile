# Build the Starbase 80 application image.
FROM node:26-slim

# Install runtime and native-module build dependencies
RUN apt-get update && apt-get install -y bash nginx wget python3 make g++

ARG BUILD_DATE

LABEL \
  maintainer="Jordan Roher <jordan@notclickable.com>" \
  org.opencontainers.image.authors="Jordan Roher <jordan@notclickable.com>" \
  org.opencontainers.image.title="starbase-80" \
  org.opencontainers.image.description="A nice app grid of icons for Docker services" \
  org.opencontainers.image.created=$BUILD_DATE \
  org.opencontainers.image.stop-timeout=1

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps

COPY . .

# Copy the nginx config to the correct folder
COPY default.conf /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/nginx.conf
RUN nginx -t

ENV NODE_ENV=production

ENV TITLE="Homelab"
ENV LOGO="https://cdn.jsdelivr.net/gh/selfhst/icons/png/homepage.png"
ENV HEADER="true"
ENV HEADERLINE="true"
ENV HEADERTOP="false"
ENV CATEGORIES="normal"
ENV BGCOLOR="theme(colors.slate.50)"
ENV BGCOLORDARK="theme(colors.gray.950)"
ENV CATEGORYBUBBLECOLORLIGHT="theme(colors.white)"
ENV CATEGORYBUBBLECOLORDARK="theme(colors.black)"
ENV THEME="auto"
ENV NEWWINDOW="true"
ENV HOVER="none"

COPY version /
EXPOSE 4173

HEALTHCHECK --interval=30s --timeout=3s --start-period=30s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:4173/healthz || exit 1

# Add signal handling for faster shutdown
STOPSIGNAL SIGTERM

RUN chmod +x /app/docker-entrypoint.sh
ENTRYPOINT ["/app/docker-entrypoint.sh"]

CMD ["nginx", "-g", "daemon off;"]