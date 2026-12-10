import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { HeaderComponent } from '../../../core/layout/header/header.component';
import { ThemeService } from '../../../core/services/theme.service';
import { FaqContentComponent } from '../../../shared/components/faq-content/faq-content.component';

@Component({
  selector: 'app-faq',
  standalone: true,
  imports: [CommonModule, RouterLink, HeaderComponent, FaqContentComponent],
  templateUrl: './faq.component.html',
  styleUrls: ['./faq.component.css']
})
export class FaqComponent implements OnInit {
  public themeService = inject(ThemeService);

  ngOnInit() {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }
}
