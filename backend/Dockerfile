# الباك إند C# (ASP.NET Core 8) — يبني من جذر المشروع: docker compose up --build
FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src
COPY backend/src/Scq.Api/Scq.Api.csproj backend/src/Scq.Api/
RUN dotnet restore backend/src/Scq.Api/Scq.Api.csproj
COPY backend/src backend/src
RUN dotnet publish backend/src/Scq.Api/Scq.Api.csproj -c Release -o /out --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:8.0
# خط عربي لتقرير PDF + بيانات المناطق الزمنية (Africa/Cairo)
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core tzdata && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /out .
RUN mkdir -p /app/uploads /app/data && chown -R app /app
USER app
ENV ASPNETCORE_URLS=http://+:8000 ASPNETCORE_ENVIRONMENT=Production Scq__UploadDir=/app/uploads
EXPOSE 8000
ENTRYPOINT ["dotnet", "Scq.Api.dll"]
