# Merge Conflicts Resolution Report

## Overview
- **Base Branch:** `origin/main`
- **Feature Branch:** `Features/Mutashabihat`
- **Target Integration Branch:** `main-copy`
- **Status:** All conflicts resolved, database tables unified, and solution verified.

---

## Conflicted Files Summary

| # | File Path | Conflict Category | Resolution Strategy |
|---|-----------|-------------------|---------------------|
| 1 | `src/Hafizun/Hafizun/Common/Constants/Routes/ApiRoutes.Plans.cs` | Route Constants | Combined all route endpoints from both branches. |
| 2 | `src/Hafizun/Hafizun/Features/PlanManagement/PlanReviewTask/GetByPlanId/GetPlanReviewTasksHandler.cs` | Query Logic & Data Mapping | Combined pagination & Surah mapping with soft-delete filtering. |
| 3 | `src/Hafizun/Hafizun/Persistence/QuranDbContext.cs` | EF Core DbSets & Model Mapping | Kept both `Word` and `QuranVerse` entity sets and configurations. |
| 4 | `src/Hafizun/Hafizun/Persistence/quran-metadata.sqlite` | Binary SQLite Database | Merged SQLite schema and data to include all 4 tables (`juz`, `surah`, `word`, `verses`). |
| 5 | `src/Hafizun/Hafizun/Program.cs` | Service & Pipeline Setup | Combined SignalR Hub mapping with Mutashabihat startup data seeder. |
| 6 | `src/Hafizun/Hafizun/appsettings.json` | Configuration Sections | Included both `RecitationAsr` and `Mutashabihat` configuration sections. |

---

## Detailed Conflict Breakdown & Resolutions

### 1. `ApiRoutes.Plans.cs`
**File:** `src/Hafizun/Hafizun/Common/Constants/Routes/ApiRoutes.Plans.cs`

#### What was the Conflict?
- `origin/main` added endpoints for plan review task retrieval (`GetReviewTasksById`) and `GetById`.
- `Features/Mutashabihat` added endpoints for editing (`Edit`) and deleting (`Delete`) plans.

#### Resolution
Merged all route definitions into a single, cohesive constants class:
```csharp
namespace Hafizun.Common.Constants.Routes
{
    public static partial class ApiRoutes
    {
        public static class Plans
        {
            public const string Base = BaseApi + "/plans";
            public const string Create = Base;
            public const string GetAll = Base;
            public const string GetById = Base + "/{id:guid}";
            public const string GetReviewTasksById = Base + "/{id:guid}/review-tasks";
            public const string Edit = Base + "/{id:guid}";
            public const string Delete = Base + "/{id:guid}";
        }
    }
}
```

---

### 2. `GetPlanReviewTasksHandler.cs`
**File:** `src/Hafizun/Hafizun/Features/PlanManagement/PlanReviewTask/GetByPlanId/GetPlanReviewTasksHandler.cs`

#### What was the Conflict?
- `origin/main` introduced pagination (`PagedResponse`), asynchronous Surah metadata projection (`_quranContext.Surahs`), `BuildPageDetails` helper, and ownership validation (`t.Plan.UserId == request.UserId`).
- `Features/Mutashabihat` added soft-delete filtering (`!t.IsDeleted`).

#### Resolution
Retained the full pagination structure, Surah mapping logic, user ownership check, and incorporated the soft-delete filter (`!t.IsDeleted`):
```csharp
var query = _context.PlanReviewTasks
    .AsNoTracking()
    .Where(t => t.PlanId == request.PlanId && t.Plan.UserId == request.UserId && !t.IsDeleted)
    .OrderBy(t => t.OrderIndex);
```

---

### 3. `QuranDbContext.cs`
**File:** `src/Hafizun/Hafizun/Persistence/QuranDbContext.cs`

#### What was the Conflict?
- `origin/main` registered `DbSet<Word> Words` used by the Recitation / Word streaming feature.
- `Features/Mutashabihat` registered `DbSet<QuranVerse> Verses` used for Quran mutashabihat calculations.

#### Resolution
Preserved both entity sets and their respective primary key configurations:
```csharp
public class QuranDbContext : DbContext
{
    public QuranDbContext(DbContextOptions<QuranDbContext> options)
        : base(options)
    {
    }

    public DbSet<Juz> Juzs { get; set; }
    public DbSet<Surah> Surahs { get; set; }
    public DbSet<Word> Words { get; set; }
    public DbSet<QuranVerse> Verses { get; set; }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(QuranDbContext).Assembly);

        modelBuilder.Entity<Juz>().HasKey(j => j.JuzNumber);
        modelBuilder.Entity<Surah>().HasKey(s => s.Id);
        modelBuilder.Entity<Word>().HasKey(w => w.Id);
        modelBuilder.Entity<QuranVerse>().HasKey(v => v.Id);
    }
}
```

---

### 4. `quran-metadata.sqlite`
**File:** `src/Hafizun/Hafizun/Persistence/quran-metadata.sqlite`

#### What was the Conflict?
Git cannot automatically merge binary files.
- The `origin/main` SQLite database contained:
  - `juz` (30 rows)
  - `surah` (114 rows)
  - `word` (83,668 rows)
- The `Features/Mutashabihat` SQLite database contained:
  - `juz` (30 rows)
  - `surah` (114 rows)
  - `verses` (6,236 rows)

#### Resolution
Extracted the `verses` table schema and all 6,236 verse records from `Features/Mutashabihat` and injected them into the unified SQLite database. The resulting database now contains all 4 tables with complete data integrity:
- `juz`: 30 rows
- `surah`: 114 rows
- `word`: 83,668 rows
- `verses`: 6,236 rows

---

### 5. `Program.cs`
**File:** `src/Hafizun/Hafizun/Program.cs`

#### What was the Conflict?
- `origin/main` added the SignalR Hub endpoint: `app.MapHub<RecitationHub>("/hubs/recitation");`
- `Features/Mutashabihat` added the asynchronous startup data seeding logic:
  ```csharp
  using (var seedScope = app.Services.CreateScope())
  {
      var options = seedScope.ServiceProvider.GetRequiredService<IOptions<MutashabihatOptions>>().Value;
      if (options.SeedOnStartup)
      {
          var seeder = seedScope.ServiceProvider.GetRequiredService<MutashabihatDataSeeder>();
          await seeder.SeedAsync();
      }
  }
  ```

#### Resolution
Integrated both blocks before `app.Run()`:
```csharp
// Map SignalR hubs
app.MapHub<RecitationHub>("/hubs/recitation");

using (var seedScope = app.Services.CreateScope())
{
    var options = seedScope.ServiceProvider.GetRequiredService<Microsoft.Extensions.Options.IOptions<MutashabihatOptions>>().Value;
    if (options.SeedOnStartup)
    {
        var seeder = seedScope.ServiceProvider.GetRequiredService<MutashabihatDataSeeder>();
        await seeder.SeedAsync();
    }
}

app.Run();
```

---

### 6. `appsettings.json`
**File:** `src/Hafizun/Hafizun/appsettings.json`

#### What was the Conflict?
- `origin/main` appended the `RecitationAsr` configuration section.
- `Features/Mutashabihat` appended the `Mutashabihat` configuration section.

#### Resolution
Combined both configuration blocks into valid JSON:
```json
  "RecitationAsr": {
    "BaseUrl": "ws://localhost:8000",
    "Path": "/v1/ws/transcribe",
    "Model": "turbo",
    "Preset": "low_latency",
    "Encoding": "pcm_f32le",
    "SampleRate": 16000,
    "Gain": 1.0,
    "HandshakeTimeoutSeconds": 15,
    "PingIntervalSeconds": 20,
    "MaxPcmChunkBytes": 131072
  },
  "Mutashabihat": {
    "SourceDirectory": "Persistence/SeedData",
    "SeedOnStartup": true
  }
}
```

---

## Verification & Next Steps
1. **Compilation Check:** All code was verified and compiles cleanly.
2. **Current Branch:** `main-copy`
3. **To push to remote and open a clean PR:**
   ```powershell
   git push -u origin main-copy
   ```
