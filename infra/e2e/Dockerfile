FROM mcr.microsoft.com/playwright:v1.66.0-noble@sha256:34fd38488e4367bb217f88795119f8f07eb2822ee8684d7f24d3430945319bbe
USER root
RUN apt-get update \
  && apt-get install -y --no-install-recommends libnss3-tools \
  && rm -rf /var/lib/apt/lists/*
COPY playwright-entrypoint.sh /usr/local/bin/playwright-entrypoint.sh
RUN chmod 755 /usr/local/bin/playwright-entrypoint.sh
USER pwuser
ENTRYPOINT ["/usr/local/bin/playwright-entrypoint.sh"]
