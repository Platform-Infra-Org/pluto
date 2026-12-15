import { useEffect, useState } from 'react';
import {
  appLanguageApiRef,
  useApiHolder,
} from '@backstage/frontend-plugin-api';

const HEBREW: Record<string, string> = {
  Home: 'ראשי',
  Requests: 'בקשות',
  Resources: 'משאבים',
  'Sign out': 'התנתקות',
  unread: 'לא נקראו',
  'Switch language': 'החלפת שפה',
  'Switch language to English': 'מעבר לממשק באנגלית',
  'Switch language to Hebrew': 'מעבר לממשק בעברית',
  'Create a request': 'יצירת בקשה',
  'Back to previous page': 'חזרה לעמוד הקודם',
  'View your requests': 'צפייה בבקשות שלך',
  'How to create a request': 'איך יוצרים בקשה',
  'Choose a category and resource': 'בחרו קטגוריה ומשאב',
  'Choose Create or Delete': 'בחרו Create או Delete',
  'Submit and track it in Requests': 'שלחו ועקבו אחריה ב־Requests',
  'Review cleanup request': 'בדיקת בקשת ניקוי',
  'Start over request': 'התחלת בקשה מחדש',
  unavailable: 'לא זמינה',
  'Loading template…': 'טוען תבנית…',
  'Cleanup requests are imported from the registry':
    'בקשות ניקוי מיובאות מהרישום',
  'Template unavailable': 'התבנית אינה זמינה',
  'Start over with saved values': 'התחלה מחדש עם הערכים שנשמרו',
  'New request': 'בקשה חדשה',
  'Welcome to Pluto': 'ברוכים הבאים ל־Pluto',
  Hi: 'שלום',
  'Choose a category, find the resource, then select the action you need.':
    'בחרו קטגוריה, מצאו את המשאב ובחרו את הפעולה הרצויה.',
  'Browse categories': 'בחירת קטגוריה',
  'Templates tagged with this category.': 'תבניות שמשויכות לקטגוריה הזו.',
  'Virtual machines': 'מכונות וירטואליות',
  Databases: 'מסדי נתונים',
  'Directory & access': 'משתמשים והרשאות',
  General: 'כללי',
  Other: 'אחר',
  'Provision and manage virtual machine resources.':
    'יצירה וניהול של משאבי מכונות וירטואליות.',
  'Create and manage database services.': 'יצירה וניהול של שירותי מסדי נתונים.',
  'Manage groups, users, and directory access.':
    'ניהול קבוצות, משתמשים והרשאות גישה.',
  'Platform requests that span multiple resource types.':
    'בקשות פלטפורמה הנוגעות למספר סוגי משאבים.',
  'Templates with missing or unrecognized category tags.':
    'תבניות שחסרים בהן תגיות או שהתגיות שלהן אינן מזוהות.',
  request: 'בקשה',
  requests: 'בקשות',
  'Choose a resource': 'בחירת משאב',
  'Step 2 of 3': 'שלב 2 מתוך 3',
  'Step 3 of 3': 'שלב 3 מתוך 3',
  'Template needs classification': 'התבנית ממתינה לסיווג',
  'No request templates are available in this category.':
    'אין תבניות בקשה זמינות בקטגוריה הזו.',
  'That resource is no longer available.': 'המשאב הזה כבר אינו זמין.',
  'What would you like to do?': 'איזו פעולה תרצו לבצע?',
  'This template has incomplete or unrecognized tags, so Pluto cannot reliably label it Create or Delete. Choose a template below to continue.':
    'חסרות בתבנית תגיות או שיש בה תגיות לא מזוהות, ולכן Pluto לא יכול לסווג אותה כיצירה או כמחיקה. בחרו תבנית כדי להמשיך.',
  Create: 'יצירה',
  Delete: 'מחיקה',
  CREATE: 'יצירה',
  DELETE: 'מחיקה',
  'Submit a new resource request.': 'שליחת בקשה ליצירת משאב.',
  'Request removal of a resource.': 'שליחת בקשה להסרת משאב.',
  Unclassified: 'לא מסווגת',
  'Choose a Create request': 'בחירת בקשת יצירה',
  'Choose a Delete request': 'בחירת בקשת מחיקה',
  'No matching request templates are available.': 'אין תבניות בקשה מתאימות.',
  'The workflow is running again — tracking it here.':
    'ה־workflow חזר לפעול — אפשר לעקוב אחריו כאן.',
  'The workflow is waiting for an approver again.':
    'ה־workflow ממתין שוב לאישור.',
  'The workflow finished successfully.': 'ה־workflow הסתיים בהצלחה.',
  'The workflow is still failed.': 'ה־workflow עדיין נכשל.',
  'The workflow no longer exists in Argo — it was cleaned up, so there is nothing left to track.':
    'ה־workflow כבר לא קיים ב־Argo — הוא נוקה ואין עוד מה לעקוב אחריו.',
  'Nothing to do — this request is not failed.':
    'אין פעולה לבצע — הבקשה הזו לא נכשלה.',
  Back: 'חזרה',
  'Create a project': 'יצירת פרויקט',
  'Join an existing project': 'הצטרפות לפרויקט קיים',
  'Not part of a platform project yet': 'עדיין לא הצטרפתם לפרויקט פלטפורמה',
  'How project membership works': 'איך עובדת החברות בפרויקט',
  'Take the tour': 'הדרכה קצרה',
  'Loading your platform projects…': 'טוען את פרויקטי הפלטפורמה שלך…',
  'Couldn’t load your platform projects. Refresh the page to try again.':
    'טעינת פרויקטי הפלטפורמה נכשלה. רעננו את העמוד ונסו שוב.',
  'You have no open requests.': 'אין לך בקשות פתוחות.',
  'Your teams’ open requests': 'הבקשות הפתוחות של הצוותים שלך',
  'View team requests': 'לצפייה בבקשות הצוותים',
  'You or your teams have no open requests.':
    'אין לך או לצוותים שלך בקשות פתוחות.',
  "You or your teams haven't made any requests yet.":
    'עדיין לא שלחת בקשות ואין בקשות של הצוותים שלך.',
  'Couldn’t load your open requests. Refresh the page to try again.':
    'טעינת הבקשות הפתוחות נכשלה. רעננו את העמוד ונסו שוב.',
  'Requests for your review': 'בקשות שממתינות לבדיקה שלך',
  'View approval queue': 'לכל הבקשות לבדיקה',
  'Couldn’t load requests for review. Refresh the page to try again.':
    'טעינת הבקשות לבדיקה נכשלה. רעננו את העמוד ונסו שוב.',
  'Track your requests and review the ones that need your input.':
    'מעקב אחר הבקשות שלך ובדיקת בקשות שממתינות לטיפולך.',
  'My teams’ requests': 'בקשות הצוותים שלי',
  'For approval': 'ממתינות לאישור',
  'All requests': 'כל הבקשות',
  Cleanup: 'ניקוי',
  'You haven’t made any requests yet.': 'עדיין לא שלחת בקשות.',
  'Nothing awaiting your approval.': 'אין בקשות שממתינות לאישור שלך.',
  'No cleanup requests in your scope.': 'אין בקשות ניקוי בתחום האחריות שלך.',
  'No requests in your scope.': 'אין בקשות בתחום האחריות שלך.',
  'Showing requests for': 'בקשות עבור',
  'Clear resource filter': 'ניקוי סינון המשאב',
  'Search requests': 'חיפוש בקשות',
  'Search resource, type, requester…': 'חיפוש לפי משאב, סוג או מבקש…',
  'Request state': 'מצב הבקשה',
  'All states': 'כל המצבים',
  'Sort requests': 'מיון בקשות',
  'Newest first': 'החדשות תחילה',
  'Oldest first': 'הישנות תחילה',
  'Request results': 'תוצאות בקשות',
  Request: 'בקשה',
  'Back to requests': 'חזרה לבקשות',
  'Request DELETE': 'בקשת מחיקה (DELETE)',
  'Approve DELETE': 'אישור מחיקה (DELETE)',
  'Created resource:': 'נוצר משאב:',
  'resources:': 'משאבים:',
  'Failed:': 'נכשלה:',
  'Re-check status': 'בדיקת מצב מחדש',
  'Re-reads the workflow in Argo. It does not restart anything.':
    'בדיקה מחדש של ה־workflow ב־Argo. הפעולה לא מפעילה אותו מחדש.',
  Details: 'פרטים',
  'Request source': 'מקור הבקשה',
  'Cleanup registry': 'רישום הניקוי',
  'Approval team': 'צוות מאשר',
  'Owner team': 'צוות אחראי',
  Policy: 'מדיניות',
  Workflow: 'Workflow',
  Phase: 'שלב',
  Updated: 'עודכנה',
  'DELETE payload source': 'מקור נתוני המחיקה (DELETE)',
  'Cleanup registry snapshot': 'עותק מרישום הניקוי',
  'Linked Git data (legacy)': 'נתוני Git מקושרים (ישן)',
  'Origin workflow': 'Workflow מקור',
  'Registry entry': 'רשומת רישום',
  'Original CREATE requester (history)': 'מבקש ה־CREATE המקורי (היסטוריה)',
  'Not linked to an original Pluto CREATE request':
    'לא מקושר לבקשת CREATE מקורית ב־Pluto',
  'Original CREATE request': 'בקשת CREATE מקורית',
  'Not linked': 'לא מקושר',
  'Owner / requesting group': 'קבוצה אחראית / מבקשת',
  'Legacy entry — project ownership applies':
    'רשומה ישנה — חלות הרשאות בעלות הפרויקט',
  'Project owners': 'בעלי הפרויקט',
  'DELETE requested by': 'בקשת DELETE נשלחה על ידי',
  'DELETE requested at': 'מועד בקשת DELETE',
  'Cleanup registry key': 'מפתח רישום הניקוי',
  Params: 'פרמטרים',
  'Cleanup deletions': 'משאבים למחיקה',
  'One approval authorizes all root DELETE requests. Each root handles its own children.':
    'אישור אחד מאשר את כל בקשות ה־DELETE למשאבי השורש. כל שורש מטפל במשאבי הבן שלו.',
  'Root resource': 'משאב שורש',
  'DELETE request': 'בקשת DELETE',
  'DELETE payload': 'נתוני DELETE',
  'Cleanup approval': 'אישור ניקוי',
  'Authorized by': 'אושר על ידי',
  'No separate approval is required.': 'לא נדרש אישור נוסף.',
  Approvals: 'אישורים',
  'This request was never decided.': 'לא התקבלה החלטה בבקשה הזו.',
  'Cleanup status unavailable': 'מצב הניקוי אינו זמין',
  'Workflow resumed.': 'ה־workflow חודש.',
  'Workflow stopped.': 'ה־workflow נעצר.',
  'Waiting for input': 'ממתין לתשובה',
  Required: 'שדה חובה',
  choose: 'בחירה',
  'Answer required:': 'נדרשת תשובה:',
  'Resume workflow': 'המשך workflow',
  'Refuse and stop': 'דחייה ועצירה',
  'This step requires:': 'השלב הזה דורש:',
  'Working…': 'מבצע…',
  'Stop workflow': 'עצירת workflow',
  'Stop this workflow?': 'לעצור את ה־workflow הזה?',
  'This ends the run rather than any one step. The workflow’s own exit handlers still run, so what it already created is cleaned up, and the request lands in FAILED.':
    'הפעולה מסיימת את כל ההרצה, ולא רק שלב מסוים. פעולות היציאה של ה־workflow עדיין ירוצו, המשאבים שכבר נוצרו ינוקו והבקשה תסומן כנכשלה.',
  'Reason (optional)': 'סיבה (לא חובה)',
  'Use Request DELETE above to send this cleanup to platform admins for approval.':
    'השתמשו בכפתור בקשת DELETE למעלה כדי לשלוח את בקשת הניקוי לאישור מנהלי הפלטפורמה.',
  'Note (optional)': 'הערה (לא חובה)',
  Approve: 'אישור',
  Reject: 'דחייה',
  'Review the DELETE roots and captured payloads above, then use Approve DELETE at the top of the page.':
    'בדקו למעלה את משאבי השורש ואת נתוני ה־DELETE שנשמרו, ואז בחרו באישור DELETE בראש העמוד.',
  'Reject cleanup': 'דחיית בקשת ניקוי',
  'Only platform admins can approve cleanup. The owning project can submit a DELETE request.':
    'רק מנהלי פלטפורמה יכולים לאשר ניקוי. הפרויקט האחראי יכול לשלוח בקשת DELETE.',
  'Only the owning service team or an admin can decide this request.':
    'רק צוות השירות האחראי או מנהל יכולים להחליט בבקשה הזו.',
  'Delete this request': 'מחיקת הבקשה',
  'Removes the request and its approval history. This cannot be undone.':
    'הבקשה והיסטוריית האישורים שלה יימחקו. אי אפשר לבטל את הפעולה.',
  'Confirm cleanup DELETE': 'אישור מחיקת המשאבים',
  'Go back to review': 'חזרה לבדיקה',
  'Approving…': 'מאשר…',
  'By pressing DELETE, you approve deletion of the resources below and start their DELETE workflows. Confirm that you reviewed each resource and its captured payload.':
    'לחיצה על DELETE מאשרת את מחיקת המשאבים הבאים ומפעילה את תהליכי המחיקה שלהם. יש לאשר שבדקתם כל משאב ואת נתוני המחיקה שנשמרו.',
  'Review resource and payload': 'בדיקת המשאב ונתוני המחיקה',
  'Review the cleanup details before deleting.':
    'בדקו את פרטי הניקוי לפני המחיקה.',
  'I reviewed the resources and their DELETE payloads.':
    'בדקתי את המשאבים ואת נתוני ה־DELETE שלהם.',
  Metrics: 'מדדים',
  'Metrics for request': 'מדדים לבקשה',
  'Cleanup requires platform admin approval.':
    'ניקוי דורש אישור של מנהלי הפלטפורמה.',
  'Waiting on the owning service team or an admin.':
    'ממתינים לצוות השירות האחראי או למנהל.',
  'Created after approval': 'ייווצר לאחר האישור',
  'Awaiting cleanup approval': 'ממתין לאישור ניקוי',
  'Review captured payload': 'בדיקת נתוני הבקשה שנשמרו',
  Cancel: 'ביטול',
  'Yes, delete request': 'כן, למחוק את הבקשה',
  'Delete request': 'מחיקת בקשה',
  Resource: 'משאב',
  State: 'מצב',
  Kind: 'קטגוריה',
  Type: 'סוג',
  Requester: 'מבקש',
  'Project owner': 'בעלים של הפרויקט',
  Created: 'נוצרה',
  Action: 'פעולה',
  Review: 'בדיקה',
  'Couldn’t refresh requests. Pluto will try again shortly.':
    'רענון הבקשות נכשל. Pluto ינסה שוב בקרוב.',
  'No requests match the filter.': 'אין בקשות שתואמות לסינון.',
  'Loading…': 'בטעינה…',
  'No cleanup requests are waiting for approval.':
    'אין בקשות ניקוי שממתינות לאישור.',
  'Pending cleanup requests': '{count} בקשות ניקוי ממתינות לאישור',
  'Open the cleanup queue to check the latest requests.':
    'פתחו את תור הניקוי כדי לבדוק את הבקשות האחרונות.',
  'Review promptly. Resources from failed or stopped requests may still exist. A platform admin must approve cleanup.':
    'חשוב לבדוק בהקדם. ייתכן שמשאבים מבקשות שנכשלו או נעצרו עדיין קיימים. מנהל פלטפורמה צריך לאשר את הניקוי.',
  'Review cleanup requests': 'בדיקת בקשות ניקוי',
  'No catalog resources are owned by you or your groups yet.':
    'עדיין אין משאבים בקטלוג שבבעלותך או בבעלות הקבוצות שלך.',
  'Couldn’t load your resources. Refresh the page to try again.':
    'טעינת המשאבים נכשלה. רעננו את העמוד ונסו שוב.',
  'Related requests': 'בקשות קשורות',
  'Related requests for': 'בקשות קשורות עבור',
  'Related Requests': 'בקשות קשורות',
  'Search resources': 'חיפוש משאבים',
  'Search by name or description': 'חיפוש לפי שם או תיאור',
  'All owners': 'כל הבעלים',
  'All types': 'כל הסוגים',
  All: 'הכל',
  'Last day': 'יום אחרון',
  'Last week': 'שבוע אחרון',
  'Last month': 'חודש אחרון',
  'Last 3 months': '3 חודשים אחרונים',
  'Last year': 'שנה אחרונה',
  Sort: 'מיון',
  'Name A–Z': 'שם א–ת',
  'No resources match these filters.': 'אין משאבים שתואמים לסינון.',
  Pages: 'עמודים',
  'Previous page': 'העמוד הקודם',
  'Next page': 'העמוד הבא',
  'Not recorded': 'לא תועד',
  Unknown: 'לא ידוע',
  'Browse catalog': 'עיון בקטלוג',
  'Recently visited': 'ביקרת לאחרונה',
  'Nothing yet': 'עדיין אין פריטים',
  'Pages you open show up here, newest first.':
    'העמודים שתפתחו יופיעו כאן, מהחדש לישן.',
  'Favourite request templates': 'תבניות בקשה מועדפות',
  'New requests are paused while the platform is being worked on. Anything already filed is unaffected.':
    'שליחת בקשות חדשות מושהית בזמן עבודות בפלטפורמה. בקשות שכבר נשלחו אינן מושפעות.',
  Maintenance: 'תחזוקה',
  'Your resources': 'המשאבים שלך',
  'No decisions': 'אין החלטות',
  'Pending platform admin approval': 'ממתינה לאישור מנהל פלטפורמה',
  'Awaiting DELETE request': 'ממתינה לבקשת DELETE',
  'Pending Approval by': 'ממתינה לאישור של',
  Approved: 'אושרה',
  'In progress': 'בתהליך',
  Succeeded: 'הסתיימה בהצלחה',
  Failed: 'נכשלה',
  Rejected: 'נדחתה',
  'Awaiting Input by': 'ממתינה לתשובה של',
  Expired: 'פג תוקף',
  'Browse resources': 'לכל המשאבים',
  'Review resources owned by you or your groups. Open a resource to see its details, relationships, and available actions.':
    'סקירת משאבים שבבעלותך או בבעלות הקבוצות שלך. פתחו משאב כדי לראות פרטים, קשרים ופעולות זמינות.',
  Owner: 'בעלים',
  'Could not load request templates. Check your connection and try again.':
    'טעינת תבניות הבקשה נכשלה. בדקו את החיבור ונסו שוב.',
  'Loading request categories…': 'טוען קטגוריות בקשה…',
  Language: 'שפה',
  'Choose the language used for Pluto’s interface. Names and resource titles stay as they are in the catalog.':
    'בחירת השפה של הממשק ב־Pluto. שמות וכותרות משאבים נשארים כפי שהם בקטלוג.',
  Hebrew: 'עברית',
  English: 'English',
  'Language preference saved in this browser.': 'העדפת השפה נשמרת בדפדפן הזה.',
  Main: 'תפריט ראשי',
  'Main navigation': 'ניווט ראשי',
  'Toggle sidebar': 'פתיחה או סגירה של סרגל הצד',
  'Expand sidebar': 'הרחבת סרגל הצד',
  'Collapse sidebar': 'צמצום סרגל הצד',
  'Platform home': 'עמוד הבית של Platform',
  'Resize sidebar': 'שינוי רוחב סרגל הצד',
  'Drag to resize — double-click to reset':
    'גררו לשינוי הרוחב — לחיצה כפולה לאיפוס',
  'Quickstart tour': 'סיור היכרות',
  Skip: 'דילוג',
  Done: 'סיום',
  Next: 'הבא',
  'Find your request work': 'כל הבקשות והעדכונים במקום אחד',
  'Home gives you a summary of your work. Open Requests to create a request, track progress, or review work that needs your input.':
    'עמוד הבית מסכם את הפעילות שלך. פתחו את בקשות כדי ליצור בקשה, לעקוב אחר התקדמות או לבדוק בקשות שממתינות לכם.',
  'Start a request': 'התחלת בקשה',
  'From Requests, choose Create a request and select the template you need. You can follow its progress in Requests.':
    'במסך הבקשות בחרו יצירת בקשה ואת התבנית הרצויה. אפשר לעקוב אחר ההתקדמות במסך הבקשות.',
  'Follow a request': 'מעקב אחר בקשה',
  'See your request status, review work that needs your input, and open any request to follow its decisions and workflow.':
    'צפו במצב הבקשה, בדקו בקשות שממתינות לטיפול ופתחו בקשה כדי לראות החלטות ואת ה־workflow שלה.',
  'Pick up where you left off': 'המשך מהמקום שבו עצרת',
  'Home shows your open requests and work ready for review. Find starred request templates under My requests.':
    'עמוד הבית מציג בקשות פתוחות ופריטים שממתינים לבדיקה. תבניות מועדפות מופיעות תחת הבקשות שלי.',
  'Pick your potion': 'בחירת ערכת צבעים',
  'Each potion is a colour scheme. Drag the shelf if it ever covers something — your colour and where you put it are remembered in this browser.':
    'כל אפשרות משנה את ערכת הצבעים. אפשר לגרור את המדף אם הוא מסתיר תוכן — הבחירה והמיקום נשמרים בדפדפן.',
};

export type PlutoLanguage = 'en' | 'he';

export function usePlutoLanguage() {
  const apiHolder = useApiHolder();
  const languageApi = apiHolder.get(appLanguageApiRef);
  const [language, setLanguage] = useState<PlutoLanguage>(() =>
    languageApi?.getLanguage().language.startsWith('he') ? 'he' : 'en',
  );

  useEffect(() => {
    if (!languageApi) return undefined;
    const subscription = languageApi
      .language$()
      .subscribe(({ language: next }) => {
        setLanguage(next.startsWith('he') ? 'he' : 'en');
      });
    return () => subscription.unsubscribe();
  }, [languageApi]);

  const isHebrew = language === 'he';
  return {
    language,
    isHebrew,
    setLanguage: (next: PlutoLanguage) => languageApi?.setLanguage(next),
    t: (english: string) => (isHebrew ? HEBREW[english] ?? english : english),
  };
}
