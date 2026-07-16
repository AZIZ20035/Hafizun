using Hafizun.Api.Common.Middleware;
using Hafizun.Common.Contracts;
using Hafizun.Common.Extensions;
using Hafizun.Common.options;
using Hafizun.Common.Services;
using Hafizun.Domain.Entities;
using Hafizun.Features.Authentication.ConfirmEmail;
using Hafizun.Features.Authentication.Register;
using Hafizun.Features.Authentication.ResendConfirmationEmail;
using Hafizun.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Hafizun
{
	public class Program
	{
		public static void Main(string[] args)
		{
			var builder = WebApplication.CreateBuilder(args);

			// Add services to the container.

			// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
			builder.Services.AddOpenApi();

			// Register DbContext
			builder.Services.AddDbContext<AppDbContext>(options =>
					options.UseSqlServer(builder.Configuration.GetConnectionString("MonsterConnection")));

			// register the options of emailSettings 
			builder.Services.Configure<EmailSettings>(builder.Configuration.GetSection(EmailSettings.SectionName));
            builder.Services.AddScoped<IEmailService, SmtpEmailService>();
            builder.Services.AddScoped<IEmailConfirmationService, EmailConfirmationService>();
            builder.Services.AddScoped<ConfirmEmailHandler>();
            builder.Services.AddScoped<ResendConfirmationEmailHandler>();


            // DI Container Configuration
            builder.Services.AddScoped<RegisterHandler>();



            builder.Services.AddAuthorization();

			// Register Identity......
			builder.Services.AddIdentity<AppUser, IdentityRole>(options =>
			{
				options.Password.RequiredLength = 8;
				options.Password.RequireNonAlphanumeric = true;
				options.Password.RequireUppercase = true;
				options.Password.RequireLowercase = true;
				options.Password.RequireDigit = true;

				options.Lockout.AllowedForNewUsers = true;
				options.Lockout.MaxFailedAccessAttempts = 5;
				options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);

				options.User.RequireUniqueEmail = true;
				options.SignIn.RequireConfirmedEmail = true;
			})
			.AddEntityFrameworkStores<AppDbContext>()
			.AddDefaultTokenProviders();

            builder.Services.Configure<DataProtectionTokenProviderOptions>(options =>
            {
                options.TokenLifespan = TimeSpan.FromHours(24); // for dev 24, for prod 2 
            });


            // JWT Configuration......



            // CORS Configuration
            builder.Services.AddCors(options =>
            {
                options.AddPolicy("FrontendPolicy", policy =>
                {
                    policy.WithOrigins("http://localhost:4200")
                          .AllowAnyHeader()
                          .AllowAnyMethod();
                });
            });

			builder.Services.AddEndpoints(typeof(Program).Assembly);

			var app = builder.Build();

			// Configure the HTTP request pipeline.
			if (app.Environment.IsDevelopment())
			{
				app.MapOpenApi();
				app.UseSwaggerUI(options =>
				{
					options.SwaggerEndpoint("/openapi/v1.json", "Hafizun API v1");
				});
			}

			app.UseMiddleware<ExceptionHandlingMiddleware>();


			app.UseHttpsRedirection();

            app.UseCors("FrontendPolicy");



            app.UseAuthorization();

			app.MapEndpoints();


			app.Run();
		}
	}
}
