FROM node:22-alpine AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Vite inlines these at build time; the browser calls the published ports
ARG VITE_API_URL=http://localhost:8000/api
ARG VITE_AI_URL=http://localhost:4000
ENV VITE_API_URL=$VITE_API_URL VITE_AI_URL=$VITE_AI_URL
RUN npm run build

FROM nginx:1.27-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
