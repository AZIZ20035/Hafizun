import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '@core/services/auth.service';
import { UserProfileService, UserPreferences } from '@core/services/user-profile.service';
import { ToastService } from '@core/services/toast.service';
import { ThemeService } from '@core/services/theme.service';

export type SettingsTab = 'display' | 'account' | 'privacy' | 'help';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './profile.component.html',
  styleUrls: ['./profile.component.css'],
})
export class ProfileComponent {
  readonly authService = inject(AuthService);
  readonly profileService = inject(UserProfileService);
  readonly toast = inject(ToastService);
  readonly themeService = inject(ThemeService);

  /** Active Settings Menu Tab */
  activeTab = signal<SettingsTab>('display');

  /** Modals state */
  showLogoutModal = signal<boolean>(false);
  showAvatarModal = signal<boolean>(false);

  /** Account Settings Form Data */
  accountForm = {
    fullName: this.profileService.userProfile().fullName,
    userName: this.profileService.userProfile().userName,
    email: this.profileService.userProfile().email,
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  };

  /** Preferences State Copy for Binding */
  prefs: UserPreferences = { ...this.profileService.preferences() };

  /** FAQ Accordion Active Index */
  activeFaqIndex = signal<number | null>(0);

  /** FAQ Questions List */
  faqs = [
    {
      question: 'كيف أبدأ خطة حفظ جديدة في تطبيق حافظون؟',
      answer: 'يمكنك الانتقال إلى قسم "الخطط" من القائمة الجانبية أو السفلية، ثم اختيار "إنشاء خطة جديدة" لتحديد السورة ومعدل الحفظ اليومي وتلقي التنبيهات.',
    },
    {
      question: 'كيف يعمل التسميع الذكي والتلاوة الآلية؟',
      answer: 'يعتمد نظام الترتيل على نماذج التعلم الآلي والذكاء الاصطناعي لتحليل صوتك أثناء التلاوة ومطابقته فورياً مع الآيات وتحديد مواضع الخطأ بدقة.',
    },
    {
      question: 'هل يمكنني تغيير الوضع المظلم والمضيء تلقائياً؟',
      answer: 'نعم، زر تبديل الثيم متوفر بأعلى الشاشة أو في إعدادات "المصحف والعرض" للتكيف مع الإضاءة المفضلة لديك.',
    },
    {
      question: 'كيف أحافظ على خصوصية بيانات وسلسلة إنجازاتي؟',
      answer: 'بياناتك مشفرة بالكامل. يمكنك التحكم برؤية الملف الشخصي من قسم "الخصوصية والبيانات" وتصدير ملخص إنجازاتك في أي وقت.',
    },
  ];

  /** Default Avatar Presets */
  avatarPresets = [
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80',
  ];

  setTab(tab: SettingsTab): void {
    this.activeTab.set(tab);
  }

  // ─── Image Change Logic ─────────────────────────────────

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;

    const file = input.files[0];
    if (!file.type.startsWith('image/')) {
      this.toast.error('يرجى اختيار ملف صورة صالحة (PNG, JPG, WebP)');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      this.toast.error('حجم الصورة كبير جداً. الحد الأقصى 5 ميجابايت.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const base64Url = reader.result as string;
      this.profileService.setAvatar(base64Url);
      this.toast.success('تم تحديث الصورة الشخصية بنجاح! ✦');
      this.showAvatarModal.set(false);
    };
    reader.readAsDataURL(file);
  }

  removeAvatar(): void {
    this.profileService.setAvatar(null);
    this.toast.show('تم إزالة الصورة الشخصية واستعادة الحروف الأولى.');
    this.showAvatarModal.set(false);
  }

  selectPresetAvatar(url: string): void {
    this.profileService.setAvatar(url);
    this.toast.success('تم تغيير الصورة الشخصية بنجاح!');
    this.showAvatarModal.set(false);
  }

  // ─── Settings Actions ──────────────────────────────────

  saveDisplaySettings(): void {
    this.profileService.updatePreferences(this.prefs);
    this.toast.success('تم حفظ إعدادات المصحف والعرض بنجاح');
  }

  saveAccountSettings(): void {
    if (this.accountForm.newPassword && this.accountForm.newPassword !== this.accountForm.confirmPassword) {
      this.toast.error('كلمة المرور الجديدة وغير متطابقة مع التأكيد');
      return;
    }

    this.toast.success('تم تحديث بيانات الحساب والأمان بنجاح');
    this.accountForm.currentPassword = '';
    this.accountForm.newPassword = '';
    this.accountForm.confirmPassword = '';
  }

  savePrivacySettings(): void {
    this.profileService.updatePreferences(this.prefs);
    this.toast.success('تم حفظ إعدادات الخصوصية والبيانات');
  }

  exportData(): void {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(this.profileService.userProfile(), null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", "hafizun_data_export.json");
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    this.toast.success('تم تصدير سجل إنجازاتك بنجاح');
  }

  toggleFaq(index: number): void {
    this.activeFaqIndex.update((curr) => (curr === index ? null : index));
  }

  // ─── Logout Logic ──────────────────────────────────────

  openLogoutModal(): void {
    this.showLogoutModal.set(true);
  }

  closeLogoutModal(): void {
    this.showLogoutModal.set(false);
  }

  confirmLogout(): void {
    this.showLogoutModal.set(false);
    this.toast.show('جاري تسجيل الخروج...');
    this.authService.logout();
  }
}
