import { usePlutoLanguage } from '../language';

const formHebrew: Record<string, string> = {
  VM: 'מכונה וירטואלית',
  'VMs to create': 'מכונות וירטואליות להקמה',
  'VM network settings demo': 'הדגמת הגדרות רשת למכונה וירטואלית',
  'Add a VM to each list, enter a manual IP address and gateway, then switch to automatic assignment. Compare the results in Review. This demo only logs the values.':
    'הוסיפו מכונה לכל רשימה, הזינו כתובת IP ושער ברירת מחדל ידנית ואז עברו להקצאה אוטומטית. השוו את התוצאות במסך הסקירה. ההדגמה מתעדת את הערכים ביומן בלבד.',
  'Current IP settings only': 'הגדרות ה־IP הנוכחיות בלבד',
  'Previous IP settings retained': 'שמירת הגדרות ה־IP הקודמות',
  Compute: 'עיבוד',
  Network: 'רשת',
  'CPU cores': 'ליבות מעבד',
  'IP address assignment': 'הקצאת כתובת IP',
  'Automatic from a network segment': 'הקצאה אוטומטית מסגמנט רשת',
  'Enter an IP address manually': 'הזנת כתובת IP ידנית',
  'Network segment': 'סגמנט רשת',
  'IP address': 'כתובת IP',
  'Prefix length': 'אורך קידומת רשת',
  'Default gateway': 'שער ברירת מחדל',
  Disks: 'דיסקים',
  Disk: 'דיסק',
  'Disk size (GB)': 'נפח דיסק (GB)',
  'In a real request, the platform finds an available IP in this segment during provisioning.':
    'בבקשה אמיתית, הפלטפורמה מאתרת כתובת IP פנויה בסגמנט הזה במהלך ההקמה.',
  'Enter an available IP address.': 'יש להזין כתובת IP פנויה.',
  'The manually entered IP address and gateway will be omitted from this request.':
    'כתובת ה־IP ושער ברירת המחדל שהוזנו ידנית לא ייכללו בבקשה.',
  item: 'פריט',
  'Add item': 'הוספת פריט',
  'Add {item}': 'הוספת {item}',
  'Expand all': 'הרחבת הכול',
  'No items yet': 'אין פריטים עדיין',
  'Move up': 'הזזה למעלה',
  'Move down': 'הזזה למטה',
  'Duplicate item': 'שכפול פריט',
  'Remove item': 'הסרת פריט',
  'Has errors': 'יש שגיאות',
  'Please fix the following errors': 'יש לתקן את השגיאות הבאות',
  Empty: 'ריק',
  Yes: 'כן',
  No: 'לא',
  'No values entered.': 'לא הוזנו ערכים.',
  '{count} items': '{count} פריטים',
  '1 item': 'פריט אחד',
};

export function usePlutoFormLanguage() {
  const { isHebrew, locale, t } = usePlutoLanguage();
  return {
    isHebrew,
    locale,
    t: (text: string, values?: Record<string, string | number>) => {
      const translated = isHebrew ? formHebrew[text] ?? t(text) : text;
      return translated.replace(/\{(\w+)\}/g, (token, key: string) =>
        String(values?.[key] ?? token),
      );
    },
  };
}
