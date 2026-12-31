FROM node:20-slim

# Create non-root user (required by Hugging Face Spaces, UID 1000)
RUN useradd -m -u 1000 user

WORKDIR /app

# Copy package manifests first for efficient Docker layer caching
COPY --chown=user:user package*.json ./
COPY --chown=user:user server/package*.json ./server/
COPY --chown=user:user client/package*.json ./client/

# Install dependencies (include devDependencies for Vite/Tailwind client build)
RUN npm install --include=dev \
  && npm --prefix server install --omit=dev \
  && npm --prefix client install --include=dev

# Copy application source
COPY --chown=user:user . .

# Build React frontend and ensure uploads directory is writable by UID 1000
RUN npm run build \
  && mkdir -p /app/server/uploads \
  && chown -R user:user /app

USER user

ENV NODE_ENV=production
ENV PORT=7860

EXPOSE 7860

CMD ["npm", "start"]
