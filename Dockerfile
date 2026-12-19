# Huddle in one container, for hosts other than AWS: the web app and API (Node) with the AI service (Python) beside it.
# It runs the local stand-ins, so data lives in the container and is lost when it restarts, emails aren't
# delivered, sign-in doesn't confirm email addresses and the AI gives offline sample answers. The full deployment is scripts/deploy.sh.
#
#   docker build -t huddle . && docker run -p 10000:10000 -e PUBLIC_BASE_URL=http://localhost:10000 huddle
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages packages
COPY services/api services/api
COPY apps/web apps/web
RUN npm ci --no-audit --no-fund && npm run build

FROM python:3.13-slim-bookworm
WORKDIR /app
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY services/ai/requirements.txt services/ai/requirements.txt
RUN pip install --no-cache-dir -r services/ai/requirements.txt "fastapi>=0.115" "uvicorn>=0.30"
COPY services/ai/dev_server.py services/ai/dev_server.py
COPY services/ai/huddle_ai services/ai/huddle_ai
COPY fixtures fixtures
COPY --from=build /app/services/api/dist/server server
COPY --from=build /app/apps/web/dist web
COPY scripts/start-container.sh start.sh
RUN useradd --create-home huddle && mkdir /data && chown huddle /data
USER huddle
ENV NODE_ENV=production WEB_DIR=/app/web DATA_DIR=/data AI_PROVIDER=stub AI_PROVIDER_LABEL="offline stub" PORT=10000
EXPOSE 10000
CMD ["bash", "start.sh"]
