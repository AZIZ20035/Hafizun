using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Hafizun.Migrations
{
    /// <inheritdoc />
    public partial class AddMemorizationSchedulingFields : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Add ConsecutiveAbsenceBalance to Plans table.
            // Default 0 ensures all existing rows start with a clean absence balance.
            migrationBuilder.AddColumn<int>(
                name: "ConsecutiveAbsenceBalance",
                table: "Plans",
                type: "int",
                nullable: false,
                defaultValue: 0);

            // Add AvailableAt to PlanMemorizationSessions.
            // Nullable — existing/Locked sessions will have null until first activated.
            migrationBuilder.AddColumn<DateTime>(
                name: "AvailableAt",
                table: "PlanMemorizationSessions",
                type: "datetime2",
                nullable: true);

            // Add ExpireAt to PlanMemorizationSessions.
            // Nullable — existing/Locked sessions will have null until first scheduled.
            migrationBuilder.AddColumn<DateTime>(
                name: "ExpireAt",
                table: "PlanMemorizationSessions",
                type: "datetime2",
                nullable: true);

            // Composite index for the daily expiry job query:
            // WHERE Status = 'Available' AND ExpireAt <= <threshold>
            migrationBuilder.CreateIndex(
                name: "IX_PlanMemorizationSessions_Status_ExpireAt",
                table: "PlanMemorizationSessions",
                columns: new[] { "Status", "ExpireAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_PlanMemorizationSessions_Status_ExpireAt",
                table: "PlanMemorizationSessions");

            migrationBuilder.DropColumn(
                name: "ExpireAt",
                table: "PlanMemorizationSessions");

            migrationBuilder.DropColumn(
                name: "AvailableAt",
                table: "PlanMemorizationSessions");

            migrationBuilder.DropColumn(
                name: "ConsecutiveAbsenceBalance",
                table: "Plans");
        }
    }
}
