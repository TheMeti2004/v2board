import { locale } from '../../i18n'

// The original thread has no sender labels or read-only states.
export const labels = {
  'en-US': {
    you: 'You', support: 'Support', missing: 'Ticket not found', closed: 'This ticket is closed.',
    waiting: 'Please wait for support to reply.', empty: 'Enter a message.',
  },
  'ru-RU': {
    you: 'Вы', support: 'Поддержка', missing: 'Обращение не найдено', closed: 'Обращение закрыто.',
    waiting: 'Дождитесь ответа поддержки.', empty: 'Введите сообщение.',
  },
  'fa-IR': {
    you: 'شما', support: 'پشتیبانی', missing: 'تیکت پیدا نشد', closed: 'این تیکت بسته شده است.',
    waiting: 'لطفاً منتظر پاسخ پشتیبانی بمانید.', empty: 'متن پیام را وارد کنید.',
  },
  'ja-JP': {
    you: 'あなた', support: 'サポート', missing: 'お問い合わせが見つかりません', closed: 'このお問い合わせは終了しました。',
    waiting: 'サポートからの返信をお待ちください。', empty: 'メッセージを入力してください。',
  },
  'ko-KR': {
    you: '나', support: '고객 지원', missing: '티켓을 찾을 수 없습니다', closed: '이 티켓은 종료되었습니다.',
    waiting: '고객 지원팀의 답변을 기다려 주세요.', empty: '메시지를 입력해 주세요.',
  },
  'vi-VN': {
    you: 'Bạn', support: 'Hỗ trợ', missing: 'Không tìm thấy yêu cầu', closed: 'Yêu cầu này đã đóng.',
    waiting: 'Vui lòng đợi bộ phận hỗ trợ trả lời.', empty: 'Vui lòng nhập tin nhắn.',
  },
  'zh-CN': {
    you: '你', support: '客服', missing: '工单不存在', closed: '此工单已关闭。',
    waiting: '请等待客服回复。', empty: '请输入消息。',
  },
  'zh-TW': {
    you: '你', support: '客服', missing: '找不到工單', closed: '此工單已關閉。',
    waiting: '請等待客服回覆。', empty: '請輸入訊息。',
  },
}[locale]
