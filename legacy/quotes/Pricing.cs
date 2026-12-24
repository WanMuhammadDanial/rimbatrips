/// <summary>The group price rules of the company RimbaTrips bought. Pure code: no web, no database, easy to test.</summary>
public static class Pricing
{
    public static readonly IReadOnlyDictionary<string, decimal> PerPerson = new Dictionary<string, decimal>
    {
        ["kinabalu"] = 1200m, ["sipadan"] = 850m, ["kinabatangan"] = 420m, ["kundasang"] = 180m,
    };

    public static decimal Discount(int people) => people switch { >= 20 => 0.15m, >= 10 => 0.10m, _ => 0m };

    // Money is decimal, never double: 0.1 + 0.2 must be 0.3.
    public static Quote For(string tourId, int people)
    {
        var full = PerPerson[tourId] * people;
        var off = Math.Round(full * Discount(people), 2, MidpointRounding.AwayFromZero);
        return new Quote(tourId, people, full, off, full - off);
    }
}

public record Quote(string TourId, int People, decimal Full, decimal Discount, decimal Total);
public record QuoteRequest(string? TourId, int People);
