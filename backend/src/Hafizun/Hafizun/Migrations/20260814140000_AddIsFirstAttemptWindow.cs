using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Hafizun.Migrations
{
    /// <inheritdoc />
    public partial class AddIsFirstAttemptWindow : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Add IsFirstAttemptWindow to PlanMemorizationSessions table.
            // Default value is false so all existing legacy sessions treat schedule windows as retry windows
            // (allowing recitation attempt anytime in [AvailableAt, ExpireAt] if schedule fields are populated).
            migrationBuilder.AddColumn<bool>(
                name: "IsFirstAttemptWindow",
                table: "PlanMemorizationSessions",
                type: "bit",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "IsFirstAttemptWindow",
                table: "PlanMemorizationSessions");
        }
    }
}
