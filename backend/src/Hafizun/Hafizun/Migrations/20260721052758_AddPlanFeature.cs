using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Hafizun.Migrations
{
    /// <inheritdoc />
    public partial class AddPlanFeature : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Plans",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    PlanName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    MemorizationSessionDays = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    PagesCountPerSession = table.Column<int>(type: "int", nullable: false),
                    MemorizationSurahIds = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    MemorizationJuzNumbers = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    MemorizationPageNumbers = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    ReviewSurahIds = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    ReviewJuzNumbers = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    ReviewPageNumbers = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Plans", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Plans_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "PlanMemorizationSessions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PlanId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OrderIndex = table.Column<int>(type: "int", nullable: false),
                    Pages = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    CompletedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PlanMemorizationSessions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PlanMemorizationSessions_Plans_PlanId",
                        column: x => x.PlanId,
                        principalTable: "Plans",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "PlanReviewTasks",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PlanId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ReviewType = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    OrderIndex = table.Column<int>(type: "int", nullable: false),
                    Pages = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    CompletedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PlanReviewTasks", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PlanReviewTasks_Plans_PlanId",
                        column: x => x.PlanId,
                        principalTable: "Plans",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_PlanMemorizationSessions_PlanId",
                table: "PlanMemorizationSessions",
                column: "PlanId");

            migrationBuilder.CreateIndex(
                name: "IX_PlanMemorizationSessions_PlanId_OrderIndex",
                table: "PlanMemorizationSessions",
                columns: new[] { "PlanId", "OrderIndex" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PlanReviewTasks_PlanId",
                table: "PlanReviewTasks",
                column: "PlanId");

            migrationBuilder.CreateIndex(
                name: "IX_PlanReviewTasks_PlanId_OrderIndex",
                table: "PlanReviewTasks",
                columns: new[] { "PlanId", "OrderIndex" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Plans_UserId",
                table: "Plans",
                column: "UserId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "PlanMemorizationSessions");

            migrationBuilder.DropTable(
                name: "PlanReviewTasks");

            migrationBuilder.DropTable(
                name: "Plans");
        }
    }
}
