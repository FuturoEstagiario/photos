using System.Text.RegularExpressions;
using Photos.Api;
using Photos.Api.Endpoints;
using Photos.Application;
using Photos.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

// O Render diz em qual porta escutar pela variável PORT.
if (Environment.GetEnvironmentVariable("PORT") is { Length: > 0 } port)
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");

builder.Services.AddOpenApi();
builder.Services
    .AddApplication()
    .AddInfrastructure(builder.Configuration);
builder.Services.AddPhotoRateLimits();
builder.Services.AddSingleton<OnlineVisitors>();
builder.Services.AddHttpClient();
builder.Services.AddHostedService<Photos.Api.Legacy.LegacyPhotoImport>();
builder.Services.AddHostedService<Photos.Api.Legacy.PublishOnStart>();
builder.Services.AddHostedService<IpRetention>();

// Só o site (produção, prévias da Vercel e desenvolvimento local) pode chamar a API.
var previewOrigin = new Regex(@"^https://photos-[a-z0-9-]+-bruno-ad70\.vercel\.app$");
var origins = new HashSet<string>(
    (builder.Configuration["CORS_ORIGINS"] ??
     "https://photos-one-azure.vercel.app,http://localhost:5173,http://localhost:4173")
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy
    .SetIsOriginAllowed(origin => origins.Contains(origin) || previewOrigin.IsMatch(origin))
    .WithMethods("GET", "POST", "PUT", "PATCH", "DELETE")
    .WithHeaders("Content-Type", "X-Curadoria-Key")));

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

// A API só devolve dados (JSON e o fluxo de "online"): nada dela deve ser
// executado, incorporado em outra página ou adivinhado como outro tipo.
app.Use(async (http, next) =>
{
    var headers = http.Response.Headers;
    headers["X-Content-Type-Options"] = "nosniff";
    headers["X-Frame-Options"] = "DENY";
    headers["Referrer-Policy"] = "no-referrer";
    headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'";
    await next();
});

app.UseCors();
app.UseRateLimiter();

app.MapGet("/health", () => Results.Ok(new { status = "ok" }))
    .WithName("Health");
app.MapLikeEndpoints();
app.MapSuggestionEndpoints();
app.MapOnlineEndpoints();
app.MapGalleryEndpoints();

app.Run();
