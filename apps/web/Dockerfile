FROM node:22-alpine AS builder
WORKDIR /app
ARG VITE_MATRIX_HOMESERVER_URL=https://matrix.willowchat.biz.id
ENV VITE_MATRIX_HOMESERVER_URL=$VITE_MATRIX_HOMESERVER_URL
ARG VITE_STREAM_API_KEY=""
ENV VITE_STREAM_API_KEY=$VITE_STREAM_API_KEY
ARG VITE_PUBLIC_POSTHOG_KEY=""
ENV VITE_PUBLIC_POSTHOG_KEY=$VITE_PUBLIC_POSTHOG_KEY
ARG VITE_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com
ENV VITE_PUBLIC_POSTHOG_HOST=$VITE_PUBLIC_POSTHOG_HOST

COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
RUN printf 'server {\n  listen 80;\n  root /usr/share/nginx/html;\n  index index.html;\n  location / {\n    try_files $uri $uri/ /index.html;\n  }\n}\n' > /etc/nginx/conf.d/default.conf
EXPOSE 80
