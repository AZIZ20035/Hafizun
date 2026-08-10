using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Hafizun.Migrations
{
    /// <inheritdoc />
    public partial class AddUserOnboardingFlags : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "DashboardOnboardingCompletedAt",
                table: "AspNetUsers",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "HasCompletedDashboardOnboarding",
                table: "AspNetUsers",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "HasCompletedPlanWizardTour",
                table: "AspNetUsers",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTime>(
                name: "PlanWizardTourCompletedAt",
                table: "AspNetUsers",
                type: "datetime2",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DashboardOnboardingCompletedAt",
                table: "AspNetUsers");

            migrationBuilder.DropColumn(
                name: "HasCompletedDashboardOnboarding",
                table: "AspNetUsers");

            migrationBuilder.DropColumn(
                name: "HasCompletedPlanWizardTour",
                table: "AspNetUsers");

            migrationBuilder.DropColumn(
                name: "PlanWizardTourCompletedAt",
                table: "AspNetUsers");
        }
    }
}
