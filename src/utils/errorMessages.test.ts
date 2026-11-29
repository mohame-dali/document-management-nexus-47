import { describe, it, expect } from 'vitest';
import { getErrorMessage } from './errorMessages';

describe('getErrorMessage', () => {
  it('translates messaging & trash backend errors into French when language is fr and strips raw Arabic fallback', () => {
    const knownArabicErr = {
      response: {
        status: 400,
        data: { message: 'يرجى تحديد المستلمين ونص الرسالة أو مرفق' },
      },
    };
    expect(getErrorMessage(knownArabicErr, 'Fallback FR', 'fr')).toBe(
      'Veuillez sélectionner des destinataires et saisir un message ou joindre un fichier'
    );

    const unknownArabicErr = {
      response: {
        status: 400,
        data: { message: 'خطأ عربي غير مترجم' },
      },
    };
    expect(getErrorMessage(unknownArabicErr, 'Erreur personnalisée', 'fr')).toBe(
      'Erreur personnalisée'
    );
  });

  it('ignores generic Axios status strings and maps HTTP 413 to localized size limit messages', () => {
    const axios413 = {
      message: 'Request failed with status code 413',
      response: { status: 413 },
    };

    expect(getErrorMessage(axios413, undefined, 'ar')).toBe(
      'حجم الملف كبير جداً. الحد الأقصى 10 ميغابايت'
    );
    expect(getErrorMessage(axios413, undefined, 'fr')).toBe(
      'Fichier trop volumineux. Maximum 10 Mo.'
    );
  });
});
