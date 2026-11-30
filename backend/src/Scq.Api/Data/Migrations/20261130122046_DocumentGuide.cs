using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scq.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class DocumentGuide : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "fields",
                table: "service_requests",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "method",
                table: "required_documents",
                type: "text",
                nullable: false,
                defaultValue: "upload");

            migrationBuilder.AddColumn<string>(
                name: "note",
                table: "required_documents",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "requirement",
                table: "required_documents",
                type: "text",
                nullable: false,
                defaultValue: "mandatory");

            // المستندات القديمة: الاختياري يفضل اختياري
            migrationBuilder.Sql("UPDATE required_documents SET requirement = 'optional' WHERE NOT is_mandatory;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "fields",
                table: "service_requests");

            migrationBuilder.DropColumn(
                name: "method",
                table: "required_documents");

            migrationBuilder.DropColumn(
                name: "note",
                table: "required_documents");

            migrationBuilder.DropColumn(
                name: "requirement",
                table: "required_documents");
        }
    }
}
