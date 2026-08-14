using Hafizun.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Hafizun.Migrations
{
    [DbContext(typeof(AppDbContext))]
    [Migration("20260811040500_AddPageNumberToRecitationWordResult")]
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
