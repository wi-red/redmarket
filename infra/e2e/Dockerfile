FROM mcr.microsoft.com/playwright:v1.65.2-noble@sha256:d25b33f3d4d72b7cdc149823ebe8ced8df5d9cd2ceb543cfc92e1bfac071d2e5
USER root
RUN apt-get update \
  && apt-get install -y --no-install-recommends libnss3-tools \
  && rm -rf /var/lib/apt/lists/*
COPY playwright-entrypoint.sh /usr/local/bin/playwright-entrypoint.sh
RUN chmod 755 /usr/local/bin/playwright-entrypoint.sh
USER pwuser
ENTRYPOINT ["/usr/local/bin/playwright-entrypoint.sh"]
