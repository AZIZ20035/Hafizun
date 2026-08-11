using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Hafizun.Migrations
{
    /// <inheritdoc />
    public partial class AddPageNumberToRecitationWordResult : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "PageNumber",
                table: "RecitationWordResults",
                type: "int",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PageNumber",
                table: "RecitationWordResults");
        }
    }
}
