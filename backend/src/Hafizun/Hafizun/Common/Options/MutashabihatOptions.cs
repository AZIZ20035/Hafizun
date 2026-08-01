namespace Hafizun.Common.Options
{
    /// <summary>
    /// Strongly-typed options for the Mutashabihat feature,
    /// bound from the "Mutashabihat" section in appsettings.json.
    /// </summary>
    public class MutashabihatOptions
    {
        public const string SectionName = "Mutashabihat";

        /// <summary>Relative (or absolute) path to the mutashabihat SQLite file.</summary>
        public string DatabasePath { get; set; } = "Persistence/mutashabihat.sqlite";

        /// <summary>
        /// Absolute path to the directory containing phrases.json and phrase_verses.json.
        /// </summary>
        public string SourceDirectory { get; set; } = string.Empty;

        /// <summary>When true, the seeder runs at application startup if the database is empty.</summary>
        public bool SeedOnStartup { get; set; } = true;
    }
}
