using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Hafizun.Migrations
{
    /// <inheritdoc />
    public partial class editinPlanReviewTaskmodel : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "AvailableAt",
                table: "PlanReviewTasks",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "CreatedAt",
                table: "PlanReviewTasks",
                type: "datetime2",
                nullable: false,
                defaultValue: new DateTime(1, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified));

            migrationBuilder.AddColumn<DateTime>(
                name: "ExpireAt",
                table: "PlanReviewTasks",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "Result",
                table: "PlanReviewTasks",
                type: "float",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "AvailableAt",
                table: "PlanReviewTasks");

            migrationBuilder.DropColumn(
                name: "CreatedAt",
                table: "PlanReviewTasks");

            migrationBuilder.DropColumn(
                name: "ExpireAt",
                table: "PlanReviewTasks");

            migrationBuilder.DropColumn(
                name: "Result",
                table: "PlanReviewTasks");
        }
    }
}
