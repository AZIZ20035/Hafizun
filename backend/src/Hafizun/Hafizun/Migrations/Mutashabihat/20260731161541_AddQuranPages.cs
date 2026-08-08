using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Hafizun.Migrations.Mutashabihat
{
    /// <inheritdoc />
    public partial class AddQuranPages : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "QuranPages",
                columns: table => new
                {
                    page_number = table.Column<int>(type: "INTEGER", nullable: false),
                    start_surah = table.Column<int>(type: "INTEGER", nullable: false),
                    start_ayah = table.Column<int>(type: "INTEGER", nullable: false),
                    end_surah = table.Column<int>(type: "INTEGER", nullable: false),
                    end_ayah = table.Column<int>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_QuranPages", x => x.page_number);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "QuranPages");
        }
    }
}
