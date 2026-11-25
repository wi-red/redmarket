FROM mcr.microsoft.com/playwright:v1.65.1-noble@sha256:1507cbfc550a63a6b7396791ca4f00df17beb56342d2447b3f106c306f525579
USER root
RUN apt-get update \
  && apt-get install -y --no-install-recommends libnss3-tools \
  && rm -rf /var/lib/apt/lists/*
COPY playwright-entrypoint.sh /usr/local/bin/playwright-entrypoint.sh
RUN chmod 755 /usr/local/bin/playwright-entrypoint.sh
USER pwuser
ENTRYPOINT ["/usr/local/bin/playwright-entrypoint.sh"]
