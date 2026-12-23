// 樂研社寄信腳本：貼到 script.google.com，執行一次 setup()，再把記錄裡的 SQL 貼到 Supabase 執行。
const URL_ = 'https://skinzixaqftdettpcfio.supabase.co';
const ANON = 'sb_publishable_Ob6dpGz4fYlLUEXKDZqrmQ_bCfJyoat'; // 公開金鑰；寄信權限靠 MAIL_KEY

function setup() {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('MAIL_KEY');
  if (!key) {
    key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('MAIL_KEY', key);
  }
  if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === 'sendMail')) {
    ScriptApp.newTrigger('sendMail').timeBased().everyMinutes(1).create();
  }
  MailApp.getRemainingDailyQuota(); // 讓授權畫面一次包含寄信權限
  console.log("select public.set_mail_key('" + key + "');");
}

function rpc(name, args) {
  const res = UrlFetchApp.fetch(URL_ + '/rest/v1/rpc/' + name, {
    method: 'post', contentType: 'application/json',
    headers: { apikey: ANON }, payload: JSON.stringify(args),
  });
  return res.getContentText() ? JSON.parse(res.getContentText()) : null;
}

function sendMail() {
  const k = PropertiesService.getScriptProperties().getProperty('MAIL_KEY');
  rpc('mail_take', { k: k }).forEach((m) => {
    try {
      MailApp.sendEmail({ to: m.to_email, subject: m.subject, body: m.body, name: '樂研社' });
    } catch (e) {
      console.error(e);
      rpc('mail_retry', { k: k, mail: m.id });
    }
  });
}
