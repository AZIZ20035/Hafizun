using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Hafizun.Migrations.Mutashabihat
{
    /// <inheritdoc />
    public partial class InitMutashabihat : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "MutashabihatPhrases",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false),
                    SurahCount = table.Column<int>(type: "INTEGER", nullable: false),
                    AyahCount = table.Column<int>(type: "INTEGER", nullable: false),
                    TotalOccurrenceCount = table.Column<int>(type: "INTEGER", nullable: false),
                    SourceSurahNumber = table.Column<int>(type: "INTEGER", nullable: false),
                    SourceAyahNumber = table.Column<int>(type: "INTEGER", nullable: false),
                    SourceFromWordIndex = table.Column<int>(type: "INTEGER", nullable: false),
                    SourceToWordIndex = table.Column<int>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MutashabihatPhrases", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "AyahMutashabihatPhrases",
                columns: table => new
                {
                    SurahNumber = table.Column<int>(type: "INTEGER", nullable: false),
                    AyahNumber = table.Column<int>(type: "INTEGER", nullable: false),
                    PhraseId = table.Column<int>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AyahMutashabihatPhrases", x => new { x.SurahNumber, x.AyahNumber, x.PhraseId });
                    table.ForeignKey(
                        name: "FK_AyahMutashabihatPhrases_MutashabihatPhrases_PhraseId",
                        column: x => x.PhraseId,
                        principalTable: "MutashabihatPhrases",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "MutashabihatPhraseOccurrences",
                columns: table => new
                {
                    Id = table.Column<long>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    PhraseId = table.Column<int>(type: "INTEGER", nullable: false),
                    SurahNumber = table.Column<int>(type: "INTEGER", nullable: false),
                    AyahNumber = table.Column<int>(type: "INTEGER", nullable: false),
                    FromWordIndex = table.Column<int>(type: "INTEGER", nullable: false),
                    ToWordIndex = table.Column<int>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MutashabihatPhraseOccurrences", x => x.Id);
                    table.ForeignKey(
                        name: "FK_MutashabihatPhraseOccurrences_MutashabihatPhrases_PhraseId",
                        column: x => x.PhraseId,
                        principalTable: "MutashabihatPhrases",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_AyahMutashabihatPhrases_PhraseId",
                table: "AyahMutashabihatPhrases",
                column: "PhraseId");

            migrationBuilder.CreateIndex(
                name: "IX_AyahMutashabihatPhrases_SurahAyah",
                table: "AyahMutashabihatPhrases",
                columns: new[] { "SurahNumber", "AyahNumber" });

            migrationBuilder.CreateIndex(
                name: "IX_MutashabihatPhraseOccurrences_PhraseId",
                table: "MutashabihatPhraseOccurrences",
                column: "PhraseId");

            migrationBuilder.CreateIndex(
                name: "IX_MutashabihatPhraseOccurrences_SurahAyah",
                table: "MutashabihatPhraseOccurrences",
                columns: new[] { "SurahNumber", "AyahNumber" });

            migrationBuilder.CreateIndex(
                name: "UX_MutashabihatPhraseOccurrences_Dedup",
                table: "MutashabihatPhraseOccurrences",
                columns: new[] { "PhraseId", "SurahNumber", "AyahNumber", "FromWordIndex", "ToWordIndex" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_MutashabihatPhrases_SourceSurahAyah",
                table: "MutashabihatPhrases",
                columns: new[] { "SourceSurahNumber", "SourceAyahNumber" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AyahMutashabihatPhrases");

            migrationBuilder.DropTable(
                name: "MutashabihatPhraseOccurrences");

            migrationBuilder.DropTable(
                name: "MutashabihatPhrases");
        }
    }
}
