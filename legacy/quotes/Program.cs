var builder = WebApplication.CreateSlimBuilder(args);
builder.Logging.ClearProviders().AddJsonConsole();                       // one JSON object per line, for CloudWatch
builder.WebHost.ConfigureKestrel(o => { o.AddServerHeader = false; o.Limits.MaxRequestBodySize = 10_000; });
builder.Services.Configure<HostOptions>(o => o.ShutdownTimeout = TimeSpan.FromSeconds(20));   // finish open requests when ECS stops us

var app = builder.Build();
var version = Environment.GetEnvironmentVariable("APP_VERSION") ?? "dev";

// Checks only this process. If it also checked a shared database, one slow database would make ECS kill every healthy copy.
app.MapGet("/health", () => Results.Ok(new { status = "ok", version }));

app.MapPost("/quotes", (QuoteRequest request, ILogger<Program> log) =>
{
    if (request.TourId is null || !Pricing.PerPerson.ContainsKey(request.TourId))
        return Results.Problem("We do not have that tour.", statusCode: 404);
    if (request.People is < 1 or > 200)
        return Results.Problem("people must be from 1 to 200.", statusCode: 400);
    var quote = Pricing.For(request.TourId, request.People);
    log.LogInformation("quote {TourId} {People} {Total}", quote.TourId, quote.People, quote.Total);
    return Results.Ok(quote);
});

app.Run();
