FROM node:20-slim

WORKDIR /app

# Baileys est en pur Node.js, aucune dépendance système obligatoire
# (on garde ca-certificates pour les appels HTTPS vers Groq/Wikipedia/Wttr)
RUN apt-get update && apt-get install -y --no-install-recommends \
  ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm install --omit=dev

COPY bot.js ./

ENV NODE_ENV=production
ENV DATA_DIR=/app/data
RUN mkdir -p /app/data

VOLUME ["/app/data"]

EXPOSE 3000

CMD ["node", "bot.js"]
