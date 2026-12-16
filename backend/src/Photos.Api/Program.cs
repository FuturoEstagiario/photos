using System.Text.RegularExpressions;
using Microsoft.AspNetCore.HttpOverrides;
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

// O Render fica na frente da API: o IP real de quem acessou vem no X-Forwarded-For.
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
});

// Só o site (produção, prévias da Vercel e desenvolvimento local) pode chamar a API.
var previewOrigin = new Regex(@"^https://photos-[a-z0-9-]+-bruno-ad70\.vercel\.app$");
var origins = new HashSet<string>(
    (builder.Configuration["CORS_ORIGINS"] ??
     "https://photos-one-azure.vercel.app,http://localhost:5173,http://localhost:4173")
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy
    .SetIsOriginAllowed(origin => origins.Contains(origin) || previewOrigin.IsMatch(origin))
    .WithMethods("GET", "PUT", "DELETE")
    .WithHeaders("Content-Type")));

var app = builder.Build();

app.UseForwardedHeaders();
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseCors();
app.UseRateLimiter();

app.MapGet("/health", () => Results.Ok(new { status = "ok" }))
    .WithName("Health");
app.MapLikeEndpoints();

app.Run();
