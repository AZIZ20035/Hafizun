import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { RecitationSessionService, SessionMode } from '../../core/services/recitation-session.service';
import { RecitationAudioService } from '../../core/services/recitation-audio.service';

export interface SurahItem {
  id: number;
  nameArabic: string;
  nameEnglish: string;
  totalAyahs: number;
  type: string;
}

@Component({
  selector: 'app-session-setup',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './session-setup.component.html',
})
export class SessionSetupComponent implements OnInit {
  Math = Math;

  // Mock Surah Dataset
  surahs: SurahItem[] = [
    { id: 1, nameArabic: 'الفاتحة', nameEnglish: 'Al-Fatihah', totalAyahs: 7, type: 'مكية' },
    { id: 2, nameArabic: 'البقرة', nameEnglish: 'Al-Baqarah', totalAyahs: 286, type: 'مدنية' },
    { id: 3, nameArabic: 'آل عمران', nameEnglish: 'Ali \'Imran', totalAyahs: 200, type: 'مدنية' },
    { id: 18, nameArabic: 'الكهف', nameEnglish: 'Al-Kahf', totalAyahs: 110, type: 'مكية' },
    { id: 36, nameArabic: 'يس', nameEnglish: 'Ya-Sin', totalAyahs: 83, type: 'مكية' },
    { id: 55, nameArabic: 'الرحمن', nameEnglish: 'Ar-Rahman', totalAyahs: 78, type: 'مدنية' },
    { id: 56, nameArabic: 'الواقعة', nameEnglish: 'Al-Waqi\'ah', totalAyahs: 96, type: 'مكية' },
    { id: 67, nameArabic: 'الملك', nameEnglish: 'Al-Mulk', totalAyahs: 30, type: 'مكية' },
    { id: 68, nameArabic: 'القلم', nameEnglish: 'Al-Qalam', totalAyahs: 52, type: 'مكية' },
    { id: 78, nameArabic: 'النبأ', nameEnglish: 'An-Naba\'', totalAyahs: 40, type: 'مكية' },
    { id: 87, nameArabic: 'الأعلى', nameEnglish: 'Al-A\'la', totalAyahs: 19, type: 'مكية' },
    { id: 112, nameArabic: 'الإخلاص', nameEnglish: 'Al-Ikhlas', totalAyahs: 4, type: 'مكية' },
    { id: 113, nameArabic: 'الفلق', nameEnglish: 'Al-Falaq', totalAyahs: 5, type: 'مكية' },
    { id: 114, nameArabic: 'الناس', nameEnglish: 'An-Nas', totalAyahs: 6, type: 'مكية' },
  ];

  filteredSurahs: SurahItem[] = [];

  // Form State
  selectedSurahId: number = 67; // Default: Surah Al-Mulk
  startAyah: number = 1;
  endAyah: number = 10;
  selectedMode: SessionMode = 'free';
  showText: boolean = true;
  searchQuery: string = '';

  // Mic test modal
  showMicModal: boolean = false;
  volumeLevel: number = 0;

  constructor(
    private sessionService: RecitationSessionService,
    private audioService: RecitationAudioService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.filteredSurahs = [...this.surahs];
    this.updateAyahBounds();

    this.audioService.volumeLevel$.subscribe((v) => {
      this.volumeLevel = v;
    });
  }

  onSearchChange(): void {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) {
      this.filteredSurahs = [...this.surahs];
      return;
    }
    this.filteredSurahs = this.surahs.filter(
      (s) =>
        s.nameArabic.includes(q) ||
        s.nameEnglish.toLowerCase().includes(q) ||
        s.id.toString() === q
    );
  }

  onSurahSelect(surahId: number): void {
    this.selectedSurahId = surahId;
    this.updateAyahBounds();
  }

  getSelectedSurah(): SurahItem | undefined {
    return this.surahs.find((s) => s.id === this.selectedSurahId);
  }

  updateAyahBounds(): void {
    const s = this.getSelectedSurah();
    const max = s ? s.totalAyahs : 30;
    this.startAyah = 1;
    this.endAyah = Math.min(10, max);
  }

  setMode(mode: SessionMode): void {
    this.selectedMode = mode;
  }

  async openMicTest(): Promise<void> {
    this.showMicModal = true;
    await this.audioService.startRecording();
  }

  closeMicTest(): void {
    this.audioService.stopRecording();
    this.showMicModal = false;
  }

  startSession(): void {
    const selectedSurah = this.getSelectedSurah();
    const maxAyahs = selectedSurah ? selectedSurah.totalAyahs : 30;
    const validStart = Math.max(1, Math.min(this.startAyah, maxAyahs));
    const validEnd = Math.min(maxAyahs, Math.max(validStart, this.endAyah));

    this.sessionService.startSession({
      surahId: this.selectedSurahId,
      startAyah: validStart,
      endAyah: validEnd,
      mode: this.selectedMode,
      showText: this.showText,
    });

    this.router.navigate(['/app/tarteel']);
  }
}
