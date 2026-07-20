import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * Custom validator for password complexity rules matching backend FluentValidation.
 * - Required (handled by Validators.required)
 * - Minimum length of 8 characters
 * - At least one uppercase letter
 * - At least one lowercase letter
 * - At least one digit
 * - At least one special character
 */
export function passwordRulesValidator(control: AbstractControl): ValidationErrors | null {
  const value = control.value as string;
  if (!value) return null;

  if (value.length < 8) {
    return {
      minlength: { requiredLength: 8, actualLength: value.length },
    };
  }
  if (!/[A-Z]/.test(value)) return { missingUpperCase: true };
  if (!/[a-z]/.test(value)) return { missingLowerCase: true };
  if (!/[0-9]/.test(value)) return { missingNumber: true };
  if (!/[^a-zA-Z0-9]/.test(value)) return { missingSpecialChar: true };

  return null;
}

/**
 * Custom cross-field validator for password confirmation.
 */
export function passwordMatchValidator(passwordControlName: string = 'password', confirmPasswordControlName: string = 'confirmPassword'): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const password = control.get(passwordControlName);
    const confirmPassword = control.get(confirmPasswordControlName);

    if (password && confirmPassword && password.value !== confirmPassword.value) {
      const errors = { ...confirmPassword.errors, passwordMismatch: true };
      confirmPassword.setErrors(errors);
      return { passwordMismatch: true };
    }

    if (confirmPassword && confirmPassword.hasError('passwordMismatch')) {
      const errors = { ...confirmPassword.errors };
      delete errors['passwordMismatch'];
      confirmPassword.setErrors(Object.keys(errors).length ? errors : null);
    }

    return null;
  };
}
