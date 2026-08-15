using FluentValidation;
using Hafizun.Api.Common.Middleware;
using Hafizun.Common.Contracts;
using Hafizun.Common.Extensions;
using Hafizun.Common.Models;
using Hafizun.Common.options;
using Hafizun.Common.Options;
using Hafizun.Common.Services;
using Hafizun.Domain.Entities;
using Hafizun.Features.Authentication.ConfirmEmail;
using Hafizun.Features.Authentication.ForgotPassword;
using Hafizun.Features.Authentication.Login;
using Hafizun.Features.Authentication.Logout;
using Hafizun.Features.Authentication.Refresh;
using Hafizun.Features.Authentication.Register;
using Hafizun.Features.Authentication.ResendConfirmationEmail;
using Hafizun.Features.Authentication.ResetPassword;
using Hafizun.Features.FreeRecitation.SessionStore;
using Hafizun.Features.PlanManagement.PlanReviewTask.Distant;
using Hafizun.Features.PlanManagement.PlanReviewTask.Distant.Create;
using Hafizun.Features.Profile.ChangeProfilePhoto;
using Hafizun.Features.Profile.CompleteOnboarding;
using Hafizun.Features.Profile.ProfileDetails;
using Hafizun.Features.Profile.SetCurrentPlan;
using Hafizun.Features.Profile.ViewProfile;
using Hafizun.Features.Quran.GetAyahs;
using Hafizun.Features.Quran.GetJuzSurahs;
using Hafizun.Features.Quran.GetSurahs;
using Hafizun.Features.Quran.Mutashabihat.Shared;
using Hafizun.Features.Recitation.Asr;
using Hafizun.Features.Recitation.Hubs;
using Hafizun.Features.Recitation.Services;
using Hafizun.Features.Recitation.Stores;
using Hafizun.Persistence;
using Hangfire;
using MediatR;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text;
using System.Threading.RateLimiting;

namespace Hafizun
{
	public class Program
	{
		public static async Task Main(string[] args)
		{
			var builder = WebApplication.CreateBuilder(args);

			// Load local settings override if present
			builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: true);

			// Add services to the container.

			// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
			// Strict numbers so OpenAPI emits type:integer (not integer|string), which breaks Swagger UI required validation.
			builder.Services.ConfigureHttpJsonOptions(options =>
			{
				options.SerializerOptions.NumberHandling =
					System.Text.Json.Serialization.JsonNumberHandling.Strict;
			});
			builder.Services.AddOpenApi();

			// Register DbContext
			builder.Services.AddDbContext<AppDbContext>(options =>
					options.UseSqlServer(builder.Configuration.GetConnectionString("MonsterConnection")));

			builder.Services.AddDbContext<QuranDbContext>(options =>
					options.UseSqlite(builder.Configuration.GetConnectionString("QuranConnection")));

			builder.Services.AddDbContext<ImlaeiDbContext>(options =>
					options.UseSqlite(builder.Configuration.GetConnectionString("ImlaeiConnection")));

			// ── Mutashabihat SQLite database ────────────────────────────────────
			builder.Services.Configure<MutashabihatOptions>(options =>
			{
				builder.Configuration.GetSection(MutashabihatOptions.SectionName).Bind(options);
				if (!Path.IsPathRooted(options.SourceDirectory))
				{
					options.SourceDirectory = Path.Combine(builder.Environment.ContentRootPath, options.SourceDirectory);
				}
			});

			builder.Services.AddDbContext<MutashabihatDbContext>(options =>
					options.UseSqlite(builder.Configuration.GetConnectionString("MutashabihatConnection")));

			builder.Services.AddScoped<IMutashabihatQueryService, MutashabihatQueryService>();
			builder.Services.AddScoped<MutashabihatDataSeeder>();

			// register the options of emailSettings 
			builder.Services.Configure<EmailSettings>(builder.Configuration.GetSection(EmailSettings.SectionName));
			builder.Services.Configure<RecitationAsrOptions>(
				builder.Configuration.GetSection(RecitationAsrOptions.SectionName));
			builder.Services.Configure<AiOptions>(
				builder.Configuration.GetSection(AiOptions.SectionName));

			builder.Services.AddHttpClient<IAiService, AiService>((sp, client) =>
			{
				var aiOptions = sp.GetRequiredService<IOptions<AiOptions>>().Value;
				client.BaseAddress = new Uri(aiOptions.BaseUrl.TrimEnd('/') + "/");

				if (!string.IsNullOrEmpty(aiOptions.ApiKey))
				{
					client.DefaultRequestHeaders.Authorization =
						new AuthenticationHeaderValue("Bearer", aiOptions.ApiKey);
				}
			});

            builder.Services.AddScoped<IEmailService, SmtpEmailService>();
            builder.Services.AddScoped<IEmailConfirmationService, EmailConfirmationService>();
            builder.Services.AddScoped<ConfirmEmailHandler>();
            builder.Services.AddScoped<ResendConfirmationEmailHandler>();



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

			// Jwt Configuration
            builder.Services.Configure<JwtOptions>(
                builder.Configuration.GetSection(JwtOptions.SectionName));

            var jwtOptions = builder.Configuration
                    .GetSection(JwtOptions.SectionName)
                    .Get<JwtOptions>() ?? throw new InvalidOperationException("JWT configuration is missing.");
            builder.Services.AddAuthentication(options =>
			{
				options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
                options.DefaultScheme = JwtBearerDefaults.AuthenticationScheme; 
				options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
			}).AddJwtBearer(option =>
			{
				option.TokenValidationParameters = new TokenValidationParameters
				{
                    ValidateIssuer = true,
                    ValidIssuer = jwtOptions.Issuer,

                    ValidateAudience = true,
                    ValidAudience = jwtOptions.Audience,

                    ValidateLifetime = true,

                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = new SymmetricSecurityKey(
                            Encoding.UTF8.GetBytes(jwtOptions.Key)),

                    ClockSkew = TimeSpan.Zero
                };

				// SignalR WebSockets/SSE cannot send Authorization headers; the JS client
				// puts the JWT in ?access_token=... — read it here for hub auth.
				option.Events = new JwtBearerEvents
				{
					OnMessageReceived = context =>
					{
						var accessToken = context.Request.Query["access_token"];
						var path = context.HttpContext.Request.Path;
						if (!string.IsNullOrEmpty(accessToken) &&
						    path.StartsWithSegments("/hubs"))
						{
							context.Token = accessToken;
						}

						return Task.CompletedTask;
					}
				};
			})
			.AddGoogle(options =>
			{
				//options.ClientId = Environment.GetEnvironmentVariable("GOOGLE_CLIENT_ID")
				//	?? throw new InvalidOperationException("GOOGLE_CLIENT_ID is missing.");

				//options.ClientSecret = Environment.GetEnvironmentVariable("GOOGLE_CLIENT_SECRET")
				//	?? throw new InvalidOperationException("GOOGLE_CLIENT_SECRET is missing.");


                options.ClientId = builder.Configuration["GOOGLE_CLIENT_ID"]
                     ?? throw new InvalidOperationException("GOOGLE_CLIENT_ID is missing.");

                options.ClientSecret = builder.Configuration["GOOGLE_CLIENT_SECRET"]
                    ?? throw new InvalidOperationException("GOOGLE_CLIENT_SECRET is missing.");

                options.CallbackPath = "/signin-google";

                options.CallbackPath = "/signin-google";
			});

			builder.Services.AddMediatR(typeof(Program).Assembly);

            // Plans feature
            builder.Services.AddScoped<Hafizun.Features.PlanManagement.Plan.CreatePlan.CreatePlanOrchestrator>();
            builder.Services.AddScoped<Hafizun.Features.PlanManagement.Plan.GetPlanDetails.GetPlanDetailsOrchestrator>();
			builder.Services.AddScoped<Hafizun.Features.PlanManagement.Plan.EditPlan.EditPlanOrchestrator>();
            builder.Services.AddScoped<Hafizun.Features.PlanManagement.Plan.DeletePlan.DeletePlanOrchestrator>();
            builder.Services.AddScoped<GenerateWeeklyTasksOrchestrator>();
			builder.Services.AddScoped<Hafizun.Features.LiveRecitation.EndLiveSession.EndLiveSessionOrchestrator>();
			builder.Services.AddScoped<Hafizun.Features.PlanManagement.PlanMemorizationSession.ExpiryJob.ProcessExpiredMemorizationSessionsOrchestrator>();
			builder.Services.AddScoped<Hafizun.Features.PlanManagement.PlanMemorizationSession.ExpiryJob.ProcessExpiredMemorizationSessionsJob>();
			builder.Services.AddScoped<Hafizun.Common.Contracts.IEgyptDateTimeHelper, Hafizun.Common.Services.EgyptDateTimeHelper>();
			builder.Services.AddScoped<Hafizun.Features.Recitation.EndSession.EndSessionOrchestrator>();


			// DI Container Configuration
			builder.Services.AddScoped<RegisterHandler>();
			builder.Services.AddScoped<LoginHandler>();
			builder.Services.AddScoped<RefreshHandler>();
			builder.Services.AddScoped<ForgotPasswordHandler>();
			builder.Services.AddScoped<ResetPasswordHandler>();
			builder.Services.AddScoped<LogoutHandler>();
			builder.Services.AddScoped<EditProfileHandler>();
			builder.Services.AddScoped<ViewProfileHandler>();
			builder.Services.AddScoped<ChangeProfilePhotoHandler>();
			builder.Services.AddScoped<CompleteOnboardingHandler>();
			builder.Services.AddScoped<SetCurrentPlanHandler>();
			builder.Services.AddScoped<GetSurahsHandler>();
			builder.Services.AddScoped<GetAyahsHandler>();
			builder.Services.AddScoped<GetJuzSurahsHandler>();
            builder.Services.AddScoped<IJwtService, JwtService>();
            builder.Services.AddScoped<ITokenHasherService, TokenHasherService>();
			builder.Services.AddScoped<IRefreshTokenService, RefreshTokenService>();
            builder.Services.AddScoped<IOtpService, OtpService>();
            builder.Services.AddScoped<IPasswordResetEmailService, PasswordResetEmailService>();
			builder.Services.AddScoped<ICurrentUser, CurrentUser>();

            // Recitation feature
            builder.Services.AddSingleton<IRecitationSessionStore, MemoryRecitationSessionStore>();
			builder.Services.AddSingleton<IPythonAsrClientFactory, PythonAsrClientFactory>();
			builder.Services.AddSingleton<IWordComparisonEngine, WordComparisonEngine>();
            builder.Services.AddSingleton<IRecitationStreamingService, RecitationStreamingService>();
            builder.Services.AddSingleton<IStreamingConnectionStore, MemoryStreamingConnectionStore>();

            // Hosted Services
            builder.Services.AddHostedService<RefreshTokenCleanupService>();

            builder.Services.AddAuthorization();
			builder.Services.AddMemoryCache();

            // Add SignalR — larger binary audio chunks (JSON base64 inflates size)
            builder.Services.AddSignalR(options =>
			{
				options.MaximumReceiveMessageSize = 256 * 1024;
				options.EnableDetailedErrors = builder.Environment.IsDevelopment();
			})
			.AddJsonProtocol(jsonOptions =>
			{
				jsonOptions.PayloadSerializerOptions.DefaultIgnoreCondition =
					System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull;
			});

            // Register Identity blocked moved before AddAuthentication

            // Add Http Context Accessor
            builder.Services.AddHttpContextAccessor();

            builder.Services.Configure<DataProtectionTokenProviderOptions>(options =>
            {
                options.TokenLifespan = TimeSpan.FromHours(24); // for dev 24, for prod 2 
            });

            // FluentValidation Configuration
            builder.Services.AddValidatorsFromAssemblyContaining<Program>();

            // CORS Configuration
            builder.Services.AddCors(options =>
            {
                options.AddPolicy("FrontendPolicy", policy =>
                {
                    policy.WithOrigins("http://localhost:4200")
                          .AllowAnyHeader()
                          .AllowAnyMethod()
                          .AllowCredentials(); // required for browser SignalR
                });
            });

            // Rate limiting — minimal fixed-window policy for forgot-password only.
            // Allows 5 requests per 15 minutes per IP to prevent email spam abuse.
            builder.Services.AddRateLimiter(options =>
            {
                options.AddFixedWindowLimiter("ForgotPasswordPolicy", limiterOptions =>
                {
                    limiterOptions.PermitLimit = 5;
                    limiterOptions.Window = TimeSpan.FromMinutes(15);
                    limiterOptions.QueueProcessingOrder = QueueProcessingOrder.OldestFirst;
                    limiterOptions.QueueLimit = 0;
                });

                // Return 429 with a generic body that does not leak email-existence information.
                options.OnRejected = async (context, cancellationToken) =>
                {
                    context.HttpContext.Response.StatusCode = StatusCodes.Status429TooManyRequests;
                    await context.HttpContext.Response.WriteAsJsonAsync(
                        new { IsSuccess = false, message = "تحقق من بريدك، أرسلنا رابط الاستعادة" },
                        cancellationToken);
                };
            });

			builder.Services.AddEndpoints(typeof(Program).Assembly);


			//Configure Hangfire
			builder.Services.AddHangfire(config =>
			{
				config.UseSimpleAssemblyNameTypeSerializer()
					  .UseRecommendedSerializerSettings()
					  .UseSqlServerStorage(
							builder.Configuration.GetConnectionString("MonsterConnection"));
			});

			builder.Services.AddHangfireServer();

			//Configure RateLimter
			builder.Services.AddRateLimiter(options =>
			{
				options.GlobalLimiter =
					PartitionedRateLimiter.Create<HttpContext, string>(httpContext =>
					{
						var userId = httpContext.User.FindFirstValue(ClaimTypes.NameIdentifier);

						var ipAddress =
							httpContext.Connection.RemoteIpAddress?.ToString()
							?? "unknown";

						var partitionKey = !string.IsNullOrWhiteSpace(userId)
						? $"user:{userId}"
						: $"ip:{httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown"}";

						return RateLimitPartition.GetSlidingWindowLimiter(
							partitionKey: partitionKey,
							factory: _ => new SlidingWindowRateLimiterOptions
							{
								PermitLimit = 50,
								Window = TimeSpan.FromSeconds(10),
								SegmentsPerWindow = 5,
								AutoReplenishment = true
							});
					});

				options.OnRejected = async (context, cancellationToken) =>
				{
					var response = context.HttpContext.Response;

					response.StatusCode = StatusCodes.Status429TooManyRequests;
					response.ContentType = "application/json";

					response.Headers.RetryAfter = "10";

					var apiResponse =  EndpointResponse<object>.Failure(null,
						"لقد تجاوزت الحد المسموح به من الطلبات. يرجى المحاولة لاحقًا.",
						Common.Enums.ErrorCode.TooManyRequests);

					await response.WriteAsJsonAsync(
						apiResponse,
						cancellationToken);
				};
			});


			var app = builder.Build();

            // Configure wwwroot, uploads directory and static files 
            var webRootPath = Path.Combine(app.Environment.ContentRootPath, "wwwroot");

            Directory.CreateDirectory(webRootPath);

            Directory.CreateDirectory(
                Path.Combine(webRootPath, "uploads", "profile-images"));

            app.UseStaticFiles();

            // Configure the HTTP request pipeline.
            if (app.Environment.IsDevelopment())
			{
				app.MapOpenApi();
				app.UseSwaggerUI(options =>
				{
					options.SwaggerEndpoint("/openapi/v1.json", "Hafizun API v1");
				});

				app.UseHangfireDashboard("/hangfire");
			}

			app.UseMiddleware<ExceptionHandlingMiddleware>();


			app.UseHttpsRedirection();

            app.UseCors("FrontendPolicy");


			app.UseRateLimiter();


            app.UseAuthentication();
            app.UseAuthorization();

			app.RegisterHangfireJobs();

			app.MapEndpoints();

            // Map SignalR hubs
            app.MapHub<RecitationHub>("/hubs/recitation");

			using (var seedScope = app.Services.CreateScope())
			{
				var appDb = seedScope.ServiceProvider.GetRequiredService<AppDbContext>();
				await appDb.Database.MigrateAsync();

				var options = seedScope.ServiceProvider.GetRequiredService<Microsoft.Extensions.Options.IOptions<MutashabihatOptions>>().Value;
				if (options.SeedOnStartup)
				{
					var seeder = seedScope.ServiceProvider.GetRequiredService<MutashabihatDataSeeder>();
					await seeder.SeedAsync();
				}
			}

            app.Run();
		}
	}
}
