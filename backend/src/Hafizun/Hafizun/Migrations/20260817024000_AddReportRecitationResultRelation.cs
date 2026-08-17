using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Hafizun.Migrations
{
    /// <inheritdoc />
    public partial class AddReportRecitationResultRelation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "RecitationResultId",
                table: "Reports",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ReportId",
                table: "RecitationResults",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Reports_RecitationResultId",
                table: "Reports",
                column: "RecitationResultId");

            migrationBuilder.CreateIndex(
                name: "IX_RecitationResults_ReportId",
                table: "RecitationResults",
                column: "ReportId");

            migrationBuilder.AddForeignKey(
                name: "FK_Reports_RecitationResults_RecitationResultId",
                table: "Reports",
                column: "RecitationResultId",
                principalTable: "RecitationResults",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_RecitationResults_Reports_ReportId",
                table: "RecitationResults",
                column: "ReportId",
                principalTable: "Reports",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Reports_RecitationResults_RecitationResultId",
                table: "Reports");

            migrationBuilder.DropForeignKey(
                name: "FK_RecitationResults_Reports_ReportId",
                table: "RecitationResults");

            migrationBuilder.DropIndex(
                name: "IX_Reports_RecitationResultId",
                table: "Reports");

            migrationBuilder.DropIndex(
                name: "IX_RecitationResults_ReportId",
                table: "RecitationResults");

            migrationBuilder.DropColumn(
                name: "RecitationResultId",
                table: "Reports");

            migrationBuilder.DropColumn(
                name: "ReportId",
                table: "RecitationResults");
        }
    }
}
