# Builds the React app and serves it from nginx, which also acts as the API gateway.
# Build context is the repository root:  docker build -f gateway/Dockerfile .
FROM node:22-alpine AS build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# No VITE_*_SERVICE_URL values: the app calls /api/... on its own origin,
# and nginx forwards those requests to the right service.
RUN npm run build

FROM nginx:1.27-alpine
COPY gateway/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
