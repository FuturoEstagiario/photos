# API das curtidas (Render). Build: na pasta backend/.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Photos.sln ./
COPY src/Photos.Domain/Photos.Domain.csproj src/Photos.Domain/
COPY src/Photos.Application/Photos.Application.csproj src/Photos.Application/
COPY src/Photos.Infrastructure/Photos.Infrastructure.csproj src/Photos.Infrastructure/
COPY src/Photos.Api/Photos.Api.csproj src/Photos.Api/
RUN dotnet restore src/Photos.Api/Photos.Api.csproj
COPY src/ src/
RUN dotnet publish src/Photos.Api/Photos.Api.csproj -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app ./
ENV ASPNETCORE_ENVIRONMENT=Production
EXPOSE 10000
ENTRYPOINT ["dotnet", "Photos.Api.dll"]
