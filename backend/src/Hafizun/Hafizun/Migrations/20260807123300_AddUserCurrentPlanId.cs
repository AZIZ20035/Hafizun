using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Hafizun.Migrations
{
    /// <inheritdoc />
    public partial class AddUserCurrentPlanId : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "CurrentPlanId",
                table: "AspNetUsers",
                type: "uniqueidentifier",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CurrentPlanId",
                table: "AspNetUsers");
        }
    }
}
