namespace Photos.Api;

/// <summary>
/// Quem está com o site aberto agora. Conta navegadores (o código anônimo de
/// cada um), não abas: duas abas do mesmo navegador contam uma pessoa.
/// Fica só na memória da API — basta, porque roda uma instância só.
/// </summary>
public sealed class OnlineVisitors
{
    /// <summary>Conexões abertas por um mesmo navegador (e por IP), para não abrirem sem limite.</summary>
    public const int MaxPerVisitor = 5;
    public const int MaxPerIp = 20;

    private readonly Lock gate = new();
    private readonly Dictionary<Guid, int> byVisitor = [];
    private readonly Dictionary<string, int> byIp = [];

    /// <summary>Dispara quando o total de pessoas muda.</summary>
    public event Action? Changed;

    public int Count
    {
        get
        {
            lock (gate) return byVisitor.Count;
        }
    }

    /// <summary>Registra uma conexão. False se este navegador ou IP já tem conexões demais.</summary>
    public bool TryJoin(Guid visitor, string ip)
    {
        bool changed;
        lock (gate)
        {
            var mine = byVisitor.GetValueOrDefault(visitor);
            var fromIp = byIp.GetValueOrDefault(ip);
            if (mine >= MaxPerVisitor || fromIp >= MaxPerIp) return false;
            byVisitor[visitor] = mine + 1;
            byIp[ip] = fromIp + 1;
            changed = mine == 0;
        }
        if (changed) Changed?.Invoke();
        return true;
    }

    public void Leave(Guid visitor, string ip)
    {
        bool changed;
        lock (gate)
        {
            changed = Decrement(byVisitor, visitor);
            Decrement(byIp, ip);
        }
        if (changed) Changed?.Invoke();
    }

    /// <summary>Tira uma conexão; true se era a última (a chave saiu da lista).</summary>
    private static bool Decrement<T>(Dictionary<T, int> counts, T key) where T : notnull
    {
        if (!counts.TryGetValue(key, out var n)) return false;
        if (n > 1)
        {
            counts[key] = n - 1;
            return false;
        }
        counts.Remove(key);
        return true;
    }
}
