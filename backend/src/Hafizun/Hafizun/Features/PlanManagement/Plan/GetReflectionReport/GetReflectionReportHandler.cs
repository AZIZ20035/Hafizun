using Hafizun.Common.Contracts;
using Hafizun.Common.Enums;
using Hafizun.Common.Models;
using Hafizun.Domain.Entities;
using Hafizun.Features.Common.WeeklyReflection;
using Hafizun.Features.FreeRecitation.Enums;
using Hafizun.Persistence;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace Hafizun.Features.PlanManagement.Plan.GetReflectionReport
{
    public class GetReflectionReportHandler
        : IRequestHandler<GetReflectionReportQuery, RequestResult<ReflectionReportResponse>>
    {
        private readonly AppDbContext _context;
        private readonly IAiService _aiService;
        private readonly ILogger<GetReflectionReportHandler> _logger;

        public GetReflectionReportHandler(
            AppDbContext context,
            IAiService aiService,
            ILogger<GetReflectionReportHandler> logger)
        {
            _context   = context;
            _aiService = aiService;
            _logger    = logger;
        }

        public async Task<RequestResult<ReflectionReportResponse>> Handle(
            GetReflectionReportQuery request,
            CancellationToken cancellationToken)
        {
            // 1. Plan ownership guard
            var planExists = await _context.Plans
                .AnyAsync(p => p.Id == request.PlanId && p.UserId == request.UserId && !p.IsDeleted,
                          cancellationToken);

            if (!planExists)
            {
                return RequestResult<ReflectionReportResponse>.Failure(
                    null!,
                    "الخطة غير موجودة أو لا تنتمي للمستخدم الحالي.",
                    ErrorCode.NotFound);
            }

            // 2. Fetch last 2 session-level Reports (excludes GeneralReport rows via TPH discriminator)
            var reports = await _context.Reports
                .AsNoTracking()
                .Where(r => r.PlanId == request.PlanId && !(r is GeneralReport))
                .OrderByDescending(r => r.CreatedAt)
                .Select(r => new ReportDto
                {
                    Id                            = r.Id,
                    Summary                       = r.Summary,
                    BestPracticeTimeRecommendation = r.BestPracticeTimeRecommendation,
                    FocusAreas                    = r.FocusAreas,
                    NextSessionAdvice             = r.NextSessionAdvice,
                    CreatedAt                     = r.CreatedAt
                })
                .Take(2)
                .ToListAsync(cancellationToken);

            var currentReport  = reports.Count > 0 ? reports[0] : null;
            var previousReport = reports.Count > 1 ? reports[1] : null;

            // 3. Session accuracy history (memorization sessions)
            var sessionAccuraciesDb = await _context.RecitationResults
                .AsNoTracking()
                .Where(r => r.UserId == request.UserId &&
                            r.PlanReviewTaskId == null &&
                            r.MemorizationSession != null &&
                            r.MemorizationSession.PlanId == request.PlanId)
                .OrderByDescending(r => r.CompletedAt)
                .Take(7)
                .Select(r => new SessionAccuracyDto
                {
                    Date     = r.CompletedAt,
                    Accuracy = (decimal)r.AccuracyPercentage
                })
                .ToListAsync(cancellationToken);

            var sessionAccuracies = sessionAccuraciesDb.OrderBy(s => s.Date).ToList();

            // 4. Revision accuracy history (review tasks)
            var revisionAccuraciesDb = await _context.RecitationResults
                .AsNoTracking()
                .Where(r => r.UserId == request.UserId &&
                            r.PlanMemorizationSessionId == null &&
                            r.ReviewTask != null &&
                            r.ReviewTask.PlanId == request.PlanId)
                .OrderByDescending(r => r.CompletedAt)
                .Take(7)
                .Select(r => new SessionAccuracyDto
                {
                    Date     = r.CompletedAt,
                    Accuracy = (decimal)r.AccuracyPercentage
                })
                .ToListAsync(cancellationToken);

            var revisionAccuracies = revisionAccuraciesDb.OrderBy(s => s.Date).ToList();

            // 5. Weekly report: return cached or generate fresh (non-blocking)
            var weeklyReport = await ResolveWeeklyReportAsync(request, currentReport, cancellationToken);

            var response = new ReflectionReportResponse
            {
                CurrentReport      = currentReport,
                PreviousReport     = previousReport,
                SessionAccuracies  = sessionAccuracies,
                RevisionAccuracies = revisionAccuracies,
                WeeklyReport       = weeklyReport
            };

            return RequestResult<ReflectionReportResponse>.Success(response, "تم جلب تقرير الانعكاس بنجاح.");
        }

        // ─────────────────────────────────────────────────────────────────────────
        // Weekly report: cache-or-generate
        // ─────────────────────────────────────────────────────────────────────────

        /// <summary>
        /// Returns a <see cref="WeeklyReportDto"/> from the cached <see cref="GeneralReport"/>
        /// if one exists and has not expired. Otherwise assembles week data from the last 7 days
        /// of recitation results, calls the AI service, persists a new <see cref="GeneralReport"/>
        /// (expires in 7 days), and returns the result.
        /// AI failures are non-blocking and return <c>null</c>.
        /// </summary>
        private async Task<WeeklyReportDto?> ResolveWeeklyReportAsync(
            GetReflectionReportQuery request,
            ReportDto? lastSessionReport,
            CancellationToken cancellationToken)
        {
            // ── Return cached non-expired report if available ─────────────────────
            var cached = await _context.GeneralReports
                .AsNoTracking()
                .Where(r => r.PlanId == request.PlanId && r.ExpireAt > DateTime.UtcNow)
                .OrderByDescending(r => r.CreatedAt)
                .FirstOrDefaultAsync(cancellationToken);

            if (cached != null)
            {
                _logger.LogInformation(
                    "Returning cached GeneralReport {Id} for PlanId {PlanId}. Expires: {ExpireAt}",
                    cached.Id, request.PlanId, cached.ExpireAt);

                return MapToDto(cached);
            }
            

            // ── Generate fresh weekly report ──────────────────────────────────────
            try
            {
                
                var weekStart = DateTime.UtcNow.AddDays(-7);

                // Load recitation results (both memorization + review) for the last 7 days
                var results = await _context.RecitationResults
                    .AsNoTracking()
                    .Where(r => r.UserId == request.UserId &&
                                r.CompletedAt >= weekStart &&
                                ((r.MemorizationSession != null &&
                                  r.MemorizationSession.PlanId == request.PlanId) ||
                                 (r.ReviewTask != null &&
                                  r.ReviewTask.PlanId == request.PlanId)))
                    .Include(r => r.WordResults)
                    .ToListAsync(cancellationToken);

                if (!results.Any())
                {
					_logger.LogInformation(
						"No recitation results found for PlanId {PlanId} in the last 7 days. Skipping weekly report generation.",
						request.PlanId);
					return null;
				}

                // Session details
                var sessionDetails = results
                    .Select(r => new SessionDetailEntry
                    {
                        TimeOfDay = r.CompletedAt,
                        Accuracy  = r.AccuracyPercentage,
                        Type = r.MemorizationSession != null ? "تسميع" : "مراجعة",
					})
                    .ToList();

                // Distinct surahs referenced in word results
                var sessionSurahs = results
                    .SelectMany(r => r.WordResults)
                    .Select(w => w.SurahNumber)
                    .Distinct()
                    .OrderBy(n => n)
                    .Select(n => $"سورة رقم {n}")
                    .ToList();

                // Top-20 distinct mistakes (Wrong / Missing words)
                var userMistakes = results
                    .SelectMany(r => r.WordResults)
                    .Where(w => w.Status == WordStatus.Wrong || w.Status == WordStatus.Missing)
                    .GroupBy(w => new { w.SurahNumber, w.AyahNumber, w.ExpectedWord })
                    .Select(g =>
                    {
                        var status = g.First().Status;
                        return new UserMistakeEntry
                        {
                            SurahName   = $"سورة رقم {g.Key.SurahNumber}",
                            AyahNumber  = g.Key.AyahNumber,
                            Description = status == WordStatus.Wrong
                                ? $"خطأ في النطق: \"{g.Key.ExpectedWord}\""
                                : $"كلمة محذوفة: \"{g.Key.ExpectedWord}\""
                        };
                    })
                    .ToList();

                // RevisionTime and BestPracticeTime come from the last session-level Report.
                // BestPracticeTimeRecommendation is the only time-related field on Report.
                // If no prior report exists for this plan, both are null (prompt handles gracefully).
                var bestPracticeTime = lastSessionReport?.BestPracticeTimeRecommendation;

                var weekData = new WeeklyReportData
                {
                    SessionsCount    = results.Count,
                    BestPracticeTime = bestPracticeTime,
                    SessionDetails   = sessionDetails,
                    SessionSurahs    = sessionSurahs,
                    UserMistakes     = userMistakes
                };

                // Build prompts and call AI
                var (systemPrompt, userPrompt) = WeeklyReportPromptBuilder.Build(weekData);

                var aiRaw = await _aiService.GenerateAsync(
                    userPrompt, systemPrompt, maxTokens: 2000, cancellationToken: cancellationToken);

                if (string.IsNullOrWhiteSpace(aiRaw))
                {
                    _logger.LogWarning(
                        "AI returned empty response for weekly report. PlanId: {PlanId}", request.PlanId);
                    return null;
                }

                // Strip optional Markdown code fence some models still add
                var json = aiRaw.Trim();
                if (json.StartsWith("```json", StringComparison.OrdinalIgnoreCase))
                {
                    json = json.Substring(7);
                    if (json.EndsWith("```"))
                        json = json[..^3];
                }
                json = json.Trim();

                var jsonOptions = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
                var aiData = JsonSerializer.Deserialize<AiWeeklyReportJson>(json, jsonOptions);

                if (aiData == null)
                {
                    _logger.LogError(
                        "Failed to deserialize AI weekly report JSON. PlanId: {PlanId} Raw: {Raw}",
                        request.PlanId, aiRaw);
                    return null;
                }

                // Persist the new GeneralReport (expires 7 days from now)
                var now = DateTime.UtcNow;
                var newReport = new GeneralReport
                {
                    Id                             = Guid.NewGuid(),
                    PlanId                         = request.PlanId,
                    Summary                        = aiData.Summary,
                    BestPracticeTimeRecommendation = aiData.BestPracticeTimeRecommendation,
                    Strengths                      = aiData.Strengths,
                    FocusAreas                     = aiData.FocusAreas,
                    NextSessionAdvice              = aiData.NextWeekAdvice, // reuses the existing column
                    CreatedAt                      = now,
                    ExpireAt                       = now.AddDays(7)
                };

                _context.GeneralReports.Add(newReport);
                await _context.SaveChangesAsync(cancellationToken);

                _logger.LogInformation(
                    "Persisted new GeneralReport {Id} for PlanId {PlanId}. Expires: {ExpireAt}",
                    newReport.Id, request.PlanId, newReport.ExpireAt);

                return MapToDto(newReport);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex,
                    "Unexpected error generating weekly report for PlanId: {PlanId}", request.PlanId);
                return null; // Non-blocking — the rest of the response is still returned
            }
        }

        private static WeeklyReportDto MapToDto(GeneralReport r) => new()
        {
            Id                             = r.Id,
            Summary                        = r.Summary,
            BestPracticeTimeRecommendation = r.BestPracticeTimeRecommendation,
            Strengths                      = r.Strengths,
            FocusAreas                     = r.FocusAreas,
            NextWeekAdvice                 = r.NextSessionAdvice,
            CreatedAt                      = r.CreatedAt,
            ExpireAt                       = r.ExpireAt
        };

        // Internal DTO matching the AI JSON response schema
        private sealed class AiWeeklyReportJson
        {
            public string Summary                        { get; init; } = string.Empty;
            public string BestPracticeTimeRecommendation { get; init; } = string.Empty;
            public string Strengths                      { get; init; } = string.Empty;
            public string FocusAreas                     { get; init; } = string.Empty;
            public string NextWeekAdvice                 { get; init; } = string.Empty;
        }
    }
}
