using Hafizun.Api.Common.Middleware;
using Hafizun.Common.Contracts;
using Hafizun.Common.Extensions;
using Hafizun.Common.Options;
using Hafizun.Common.Services;
using Hafizun.Domain.Entities;
using Hafizun.Features.Authentication.Login;
using Hafizun.Features.Authentication.Register;
using Hafizun.Persistence;
using MediatR;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using System.Text;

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

			builder.Services.AddAuthentication(options =>
			{
				options.DefaultScheme = JwtBearerDefaults.AuthenticationScheme; 
				options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
			})
			.AddGoogle(options =>
			{
				options.ClientId = Environment.GetEnvironmentVariable("GOOGLE_CLIENT_ID")
					?? throw new InvalidOperationException("GOOGLE_CLIENT_ID is missing.");

				options.ClientSecret = Environment.GetEnvironmentVariable("GOOGLE_CLIENT_SECRET")
					?? throw new InvalidOperationException("GOOGLE_CLIENT_SECRET is missing.");

				options.CallbackPath = "/signin-google";
			});

			builder.Services.AddAuthorization();

			builder.Services.AddMediatR(typeof(Program).Assembly); 

			// Register Identity......
			builder.Services.AddIdentity<AppUser, IdentityRole>(options =>

			// DI Container Configuration
			builder.Services.AddScoped<RegisterHandler>();
			builder.Services.AddScoped<LoginHandler>();
			builder.Services.AddScoped<IJwtService, JwtService>();
            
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

				options.User.RequireUniqueEmail = false;
			})
			.AddEntityFrameworkStores<AppDbContext>()
			.AddDefaultTokenProviders();


			// JWT Configuration......
			builder.Services.Configure<JwtOptions>(
				builder.Configuration.GetSection(JwtOptions.SectionName));

			builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
				.AddJwtBearer(option =>
				{
					option.TokenValidationParameters = new TokenValidationParameters
					{
						ValidateIssuer = true,
						ValidIssuer = builder.Configuration["Jwt:Issuer"],

						ValidateAudience = true,
						ValidAudience = builder.Configuration["Jwt:Audience"],

						ValidateLifetime = true,

						ValidateIssuerSigningKey = true,
						IssuerSigningKey = new SymmetricSecurityKey(
							Encoding.UTF8.GetBytes(builder.Configuration["Jwt:Key"])),

						ClockSkew = TimeSpan.Zero
					};
				});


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


            app.UseAuthentication();
            app.UseAuthorization();

			app.MapEndpoints();


			app.Run();
		}
	}
}
