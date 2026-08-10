using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Hafizun.Migrations
{
    /// <inheritdoc />
    public partial class AddRecitationResults : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "RecitationResults",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserId = table.Column<string>(type: "nvarchar(450)", maxLength: 450, nullable: false),
                    PlanMemorizationSessionId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    PlanReviewTaskId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    AccuracyPercentage = table.Column<double>(type: "float", nullable: false),
                    TotalWords = table.Column<int>(type: "int", nullable: false),
                    CorrectWords = table.Column<int>(type: "int", nullable: false),
                    MistakeCount = table.Column<int>(type: "int", nullable: false),
                    DurationTicks = table.Column<long>(type: "bigint", nullable: false),
                    StartedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CompletedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RecitationResults", x => x.Id);
                    table.ForeignKey(
                        name: "FK_RecitationResults_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.NoAction);
                    table.ForeignKey(
                        name: "FK_RecitationResults_PlanMemorizationSessions_PlanMemorizationSessionId",
                        column: x => x.PlanMemorizationSessionId,
                        principalTable: "PlanMemorizationSessions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.NoAction);
                    table.ForeignKey(
                        name: "FK_RecitationResults_PlanReviewTasks_PlanReviewTaskId",
                        column: x => x.PlanReviewTaskId,
                        principalTable: "PlanReviewTasks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.NoAction);
                });

            migrationBuilder.CreateTable(
                name: "word",
                columns: table => new
                {
                    id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    location = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    surah = table.Column<int>(type: "int", nullable: false),
                    ayah = table.Column<int>(type: "int", nullable: false),
                    word = table.Column<int>(type: "int", nullable: false),
                    text = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_word", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "RecitationWordResults",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RecitationResultId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    GlobalIndex = table.Column<int>(type: "int", nullable: false),
                    SurahNumber = table.Column<int>(type: "int", nullable: false),
                    AyahNumber = table.Column<int>(type: "int", nullable: false),
                    WordNumber = table.Column<int>(type: "int", nullable: false),
                    ExpectedWord = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    SpokenWord = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Status = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RecitationWordResults", x => x.Id);
                    table.ForeignKey(
                        name: "FK_RecitationWordResults_RecitationResults_RecitationResultId",
                        column: x => x.RecitationResultId,
                        principalTable: "RecitationResults",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.NoAction);
                });

            migrationBuilder.CreateIndex(
                name: "IX_RecitationResults_PlanMemorizationSessionId",
                table: "RecitationResults",
                column: "PlanMemorizationSessionId");

            migrationBuilder.CreateIndex(
                name: "IX_RecitationResults_PlanReviewTaskId",
                table: "RecitationResults",
                column: "PlanReviewTaskId");

            migrationBuilder.CreateIndex(
                name: "IX_RecitationResults_UserId",
                table: "RecitationResults",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_RecitationWordResults_RecitationResultId",
                table: "RecitationWordResults",
                column: "RecitationResultId");

            migrationBuilder.CreateIndex(
                name: "IX_word_surah_ayah_word",
                table: "word",
                columns: new[] { "surah", "ayah", "word" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "RecitationWordResults");

            migrationBuilder.DropTable(
                name: "word");

            migrationBuilder.DropTable(
                name: "RecitationResults");
        }
    }
}
