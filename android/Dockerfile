FROM eclipse-temurin:21-jdk-noble
ENV ANDROID_HOME=/opt/android-sdk
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl unzip zip libstdc++6 zlib1g libgcc-s1 libatomic1 && rm -rf /var/lib/apt/lists/*
RUN set -eu; cd /tmp; curl -fsSL --retry 4 https://dl.google.com/android/repository/build-tools_r35_linux.zip -o tools.zip; curl -fsSL --retry 4 https://dl.google.com/android/repository/platform-35_r02.zip -o platform.zip; echo 'bd3a4966912eb8b30ed0d00b0cda6b6543b949d5ffe00bea54c04c81e1561d88  tools.zip' | sha256sum -c -; echo '0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0  platform.zip' | sha256sum -c -; mkdir -p "$ANDROID_HOME/build-tools" "$ANDROID_HOME/platforms"; unzip -q tools.zip; mv android-15 "$ANDROID_HOME/build-tools/35.0.0"; unzip -q platform.zip -d "$ANDROID_HOME/platforms"; rm tools.zip platform.zip
WORKDIR /app
COPY android/ android/
RUN sed -i 's/\r$//' android/build.sh
ENTRYPOINT ["bash","android/build.sh"]
