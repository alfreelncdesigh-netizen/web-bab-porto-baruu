import { LanguageCode } from '../contexts/LanguageContext';

// Locale map for Intl.DateTimeFormat across supported languages
const INTL_LOCALE_MAP: Record<LanguageCode, string> = {
  id: 'id-ID',
  en: 'en-US',
  ja: 'ja-JP',
  zh: 'zh-CN',
  es: 'es-ES',
  ar: 'ar-SA',
  fr: 'fr-FR',
  de: 'de-DE',
  pt: 'pt-PT',
  ko: 'ko-KR',
};

export function getLocaleForLanguage(lang: LanguageCode): string {
  return INTL_LOCALE_MAP[lang] || 'id-ID';
}

// Comprehensive dictionary for instant 0ms translation of known terms & default content
export const BUILTIN_TRANSLATIONS: Record<string, Partial<Record<LanguageCode, string>>> = {
  // Categories & Topics
  'Semua': {
    en: 'All', ja: 'すべて', zh: '全部', es: 'Todos', ar: 'الكل', fr: 'Tous', de: 'Alle', pt: 'Todos', ko: '전체'
  },
  'Tren Warna': {
    en: 'Color Trends', ja: 'カラートレンド', zh: '色彩趋势', es: 'Tendencias de Color', ar: 'اتجاهات الألوان', fr: 'Tendances Couleur', de: 'Farbtrends', pt: 'Tendências de Cor', ko: '색상 트렌드'
  },
  'Tren Desain': {
    en: 'Design Trends', ja: 'デザイントレンド', zh: '设计趋势', es: 'Tendencias de Diseño', ar: 'اتجاهات التصميم', fr: 'Tendances Design', de: 'Designtrends', pt: 'Tendências de Design', ko: '디자인 트렌드'
  },
  'Tips Branding': {
    en: 'Branding Tips', ja: 'ブランディングのヒント', zh: '品牌打造技巧', es: 'Consejos de Marca', ar: 'نصائح العلامة التجارية', fr: 'Conseils de Marque', de: 'Branding-Tipps', pt: 'Dicas de Branding', ko: '브랜딩 팁'
  },
  'Jasa & Order': {
    en: 'Services & Orders', ja: 'サービス＆注文', zh: '服务与下单', es: 'Servicios y Pedidos', ar: 'الخدمات والطلبات', fr: 'Services & Commandes', de: 'Dienste & Bestellungen', pt: 'Serviços e Pedidos', ko: '서비스 및 주문'
  },
  'Panduan Order': {
    en: 'Order Guide', ja: '注文ガイド', zh: '下单指南', es: 'Guía de Pedido', ar: 'دليل الطلب', fr: 'Guide de Commande', de: 'Bestellanleitung', pt: 'Guia de Pedido', ko: '주문 가이드'
  },
  'Postingan Instagram': {
    en: 'Instagram Posts', ja: 'Instagram投稿', zh: 'Instagram 帖子', es: 'Publicaciones de Instagram', ar: 'منشورات إنستغرام', fr: 'Publications Instagram', de: 'Instagram-Beiträge', pt: 'Posts do Instagram', ko: '인스타그램 포스트'
  },
  'Poster Promosi': {
    en: 'Promo Posters', ja: 'プロモーションポスター', zh: '宣传海报', es: 'Pósteres Promocionales', ar: 'ملصقات ترويجية', fr: 'Affiches Promotionnelles', de: 'Werbeposter', pt: 'Cartazes Promocionais', ko: '프로모션 포스터'
  },
  'Poster': {
    en: 'Poster', ja: 'ポスター', zh: '海报', es: 'Póster', ar: 'ملصق', fr: 'Affiche', de: 'Poster', pt: 'Cartaz', ko: '포스터'
  },
  'Identitas Visual': {
    en: 'Visual Identity', ja: 'ビジュアルアイデンティティ', zh: '视觉识别', es: 'Identidad Visual', ar: 'الهوية البصرية', fr: 'Identité Visuelle', de: 'Visuelle Identität', pt: 'Identidade Visual', ko: '시각적 아이덴티티'
  },
  'Mockup 3D': {
    en: '3D Mockup', ja: '3Dモックアップ', zh: '3D 模型', es: 'Mockup 3D', ar: 'نماذج ثلاثية الأبعاد', fr: 'Maquette 3D', de: '3D-Mockup', pt: 'Mockup 3D', ko: '3D 목업'
  },
  'Desain Grafis': {
    en: 'Graphic Design', ja: 'グラフィックデザイン', zh: '平面设计', es: 'Diseño Gráfico', ar: 'التصميم الجرافيكي', fr: 'Design Graphique', de: 'Grafikdesign', pt: 'Design Gráfico', ko: '그래픽 디자인'
  },
  'Desainer Grafis': {
    en: 'Graphic Designer', ja: 'グラフィックデザイナー', zh: '平面设计师', es: 'Diseñador Gráfico', ar: 'مصمم جرافيك', fr: 'Designer Graphique', de: 'Grafikdesigner', pt: 'Designer Gráfico', ko: '그래픽 디자이너'
  },
  'Desain Logo': {
    en: 'Logo Design', ja: 'ロゴデザイン', zh: '标志设计', es: 'Diseño de Logo', ar: 'تصميم الشعار', fr: 'Design de Logo', de: 'Logo-Design', pt: 'Design de Logotipo', ko: '로고 디자인'
  },
  'UI/UX': {
    en: 'UI/UX', ja: 'UI/UX', zh: 'UI/UX', es: 'UI/UX', ar: 'UI/UX', fr: 'UI/UX', de: 'UI/UX', pt: 'UI/UX', ko: 'UI/UX'
  },
  'Branding': {
    en: 'Branding', ja: 'ブランディング', zh: '品牌设计', es: 'Branding', ar: 'العلامة التجارية', fr: 'Branding', de: 'Branding', pt: 'Branding', ko: '브랜딩'
  },
  'Web Design': {
    en: 'Web Design', ja: 'ウェブデザイン', zh: '网页设计', es: 'Diseño Web', ar: 'تصميم الويب', fr: 'Web Design', de: 'Webdesign', pt: 'Web Design', ko: '웹 디자인'
  },
  'PowerPoint': {
    en: 'PowerPoint', ja: 'PowerPoint', zh: 'PowerPoint', es: 'PowerPoint', ar: 'باوربوينت', fr: 'PowerPoint', de: 'PowerPoint', pt: 'PowerPoint', ko: '파워포인트'
  },

  // Common UI Labels (0ms instant switch across CV, Contact, Experience, Portfolio, Footer)
  'Kembali ke Beranda': {
    en: 'Back to Home', ja: 'ホームに戻る', zh: '返回首页', es: 'Volver al Inicio', ar: 'العودة إلى الرئيسية', fr: 'Retour à l\'accueil', de: 'Zurück zur Startseite', pt: 'Voltar ao Início', ko: '홈으로 돌아가기'
  },
  'Muat Ulang': {
    en: 'Reload', ja: '再読み込み', zh: '重新加载', es: 'Recargar', ar: 'إعادة التحميل', fr: 'Recharger', de: 'Neu laden', pt: 'Recarregar', ko: '새로고침'
  },
  'Coba Lagi': {
    en: 'Try Again', ja: '再試行', zh: '重试', es: 'Intentar de nuevo', ar: 'حاول مجدداً', fr: 'Réessayer', de: 'Erneut versuchen', pt: 'Tentar novamente', ko: '다시 시도'
  },
  'Unduh PL': {
    en: 'Download PL', ja: 'PLをダウンロード', zh: '下载价目表', es: 'Descargar PL', ar: 'تحميل قائمة الأسعار', fr: 'Télécharger PL', de: 'PL herunterladen', pt: 'Baixar PL', ko: 'PL 다운로드'
  },
  'Kirim Email': {
    en: 'Send Email', ja: 'メール送信', zh: '发送邮件', es: 'Enviar Correo', ar: 'إرسال بريد', fr: 'Envoyer un e-mail', de: 'E-Mail senden', pt: 'Enviar E-mail', ko: '이메일 보내기'
  },
  'Chat WA': {
    en: 'Chat WA', ja: 'WAで相談', zh: 'WA 咨询', es: 'Chat WA', ar: 'محادثة واتساب', fr: 'Discuter sur WA', de: 'WA-Chat', pt: 'Chat WA', ko: 'WA 채팅'
  },
  'Lokasi': {
    en: 'Location', ja: '所在地', zh: '地点', es: 'Ubicación', ar: 'الموقع', fr: 'Lieu', de: 'Standort', pt: 'Localização', ko: '위치'
  },
  'Salin Tautan Portofolio': {
    en: 'Copy Portfolio Link', ja: 'ポートフォリオリンクをコピー', zh: '复制作品集链接', es: 'Copiar enlace del portafolio', ar: 'نسخ رابط المعرض', fr: 'Copier le lien du portfolio', de: 'Portfolio-Link kopieren', pt: 'Copiar link do portfólio', ko: '포트폴리오 링크 복사'
  },
  'Salin Tautan': {
    en: 'Copy Link', ja: 'リンクをコピー', zh: '复制链接', es: 'Copiar enlace', ar: 'نسخ الرابط', fr: 'Copier le lien', de: 'Link kopieren', pt: 'Copiar link', ko: '링크 복사'
  },
  'Salin': {
    en: 'Copy', ja: 'コピー', zh: '复制', es: 'Copiar', ar: 'نسخ', fr: 'Copier', de: 'Kopieren', pt: 'Copiar', ko: '복사'
  },
  'Tersalin': {
    en: 'Copied', ja: 'コピー済み', zh: '已复制', es: 'Copiado', ar: 'تم النسخ', fr: 'Copié', de: 'Kopiert', pt: 'Copiado', ko: '복사됨'
  },
  'Tutup (Esc)': {
    en: 'Close (Esc)', ja: '閉じる (Esc)', zh: '关闭 (Esc)', es: 'Cerrar (Esc)', ar: 'إغلاق (Esc)', fr: 'Fermer (Esc)', de: 'Schließen (Esc)', pt: 'Fechar (Esc)', ko: '닫기 (Esc)'
  },
  'Gambar Gagal Dimuat': {
    en: 'Failed to Load Image', ja: '画像を読み込めませんでした', zh: '图片加载失败', es: 'No se pudo cargar la imagen', ar: 'فشل تحميل الصورة', fr: 'Échec du chargement de l\'image', de: 'Bild konnte nicht geladen werden', pt: 'Falha ao carregar imagem', ko: '이미지 로드 실패'
  },
  'Sumber file tidak dapat diakses': {
    en: 'File source cannot be accessed', ja: 'ファイルソースにアクセスできません', zh: '无法访问文件源', es: 'No se puede acceder a la fuente del archivo', ar: 'لا يمكن الوصول إلى مصدر الملف', fr: 'Source du fichier inaccessible', de: 'Dateiquelle nicht erreichbar', pt: 'Fonte do arquivo inacessível', ko: '파일 소스에 접근할 수 없습니다'
  },
  'Bagikan': {
    en: 'Share', ja: '共有', zh: '分享', es: 'Compartir', ar: 'مشاركة', fr: 'Partager', de: 'Teilen', pt: 'Compartilhar', ko: '공유'
  },
  'Layar Penuh': {
    en: 'Fullscreen', ja: '全画面', zh: '全屏', es: 'Pantalla completa', ar: 'ملء الشاشة', fr: 'Plein écran', de: 'Vollbild', pt: 'Tela cheia', ko: '전체 화면'
  },
  'Diskusi Proyek': {
    en: 'Discuss Project', ja: 'プロジェクト相談', zh: '洽谈项目', es: 'Discutir proyecto', ar: 'مناقشة المشروع', fr: 'Discuter du projet', de: 'Projekt besprechen', pt: 'Discutir projeto', ko: '프로젝트 상담'
  },
  'Kunjungi Tautan': {
    en: 'Visit Link', ja: 'リンクを開く', zh: '访问链接', es: 'Visitar enlace', ar: 'زيارة الرابط', fr: 'Visiter le lien', de: 'Link besuchen', pt: 'Visitar link', ko: '링크 방문'
  },
  'Karya Lainnya': {
    en: 'More Works', ja: 'その他の作品', zh: '更多作品', es: 'Más obras', ar: 'أعمال أخرى', fr: 'Autres œuvres', de: 'Weitere Werke', pt: 'Mais trabalhos', ko: '다른 작품'
  },
  'Bagikan Karya ke Media Sosial': {
    en: 'Share Artwork to Social Media', ja: '作品をSNSで共有', zh: '分享作品到社交媒体', es: 'Compartir obra en redes sociales', ar: 'مشاركة العمل على وسائل التواصل', fr: 'Partager l\'œuvre sur les réseaux', de: 'Werk in sozialen Medien teilen', pt: 'Compartilhar obra nas redes sociais', ko: '소셜 미디어에 작품 공유'
  },
  'Tautan berhasil disalin ke clipboard!': {
    en: 'Link copied to clipboard!', ja: 'リンクをクリップボードにコピーしました！', zh: '链接已复制到剪贴板！', es: '¡Enlace copiado al portapapeles!', ar: 'تم نسخ الرابط إلى الحافظة!', fr: 'Lien copié dans le presse-papiers !', de: 'Link in die Zwischenablage kopiert!', pt: 'Link copiado para a área de transferência!', ko: '링크가 클립보드에 복사되었습니다!'
  },
  'Reset Pencarian': {
    en: 'Reset Search', ja: '検索をリセット', zh: '重置搜索', es: 'Restablecer búsqueda', ar: 'إعادة ضبط البحث', fr: 'Réinitialiser la recherche', de: 'Suche zurücksetzen', pt: 'Redefinir busca', ko: '검색 초기화'
  },
  'Belum ada karya yang ditampilkan.': {
    en: 'No artworks displayed yet.', ja: '表示する作品はまだありません。', zh: '暂无可展示的作品。', es: 'Aún no hay obras para mostrar.', ar: 'لا توجد أعمال معروضة بعد.', fr: 'Aucune œuvre affichée pour le moment.', de: 'Noch keine Werke vorhanden.', pt: 'Nenhum trabalho exibido ainda.', ko: '표시된 작품이 없습니다.'
  },
  'Data karya gagal dimuat dari Vercel Blob.': {
    en: 'Failed to load artwork data.', ja: '作品データの読み込みに失敗しました。', zh: '作品数据加载失败。', es: 'Error al cargar los datos de las obras.', ar: 'فشل تحميل بيانات الأعمال.', fr: 'Échec du chargement des œuvres.', de: 'Werkdaten konnten nicht geladen werden.', pt: 'Falha ao carregar os trabalhos.', ko: '작품 데이터를 불러오지 못했습니다.'
  },
  'Kolaborasi': {
    en: 'Collaboration', ja: 'コラボレーション', zh: '合作', es: 'Colaboración', ar: 'تعاون', fr: 'Collaboration', de: 'Zusammenarbeit', pt: 'Colaboração', ko: '협업'
  },
  'Kolaborasi dengan': {
    en: 'Collaboration with', ja: 'コラボ相手：', zh: '合作方：', es: 'Colaboración con', ar: 'تعاون مع', fr: 'Collaboration avec', de: 'Zusammenarbeit mit', pt: 'Colaboração com', ko: '협업:'
  },
  'Karya Kolaborasi Mitra': {
    en: 'Partner Collaboration Work', ja: 'パートナーコラボ作品', zh: '合作伙伴联名作品', es: 'Obra en colaboración', ar: 'عمل تعاوني مع شريك', fr: 'Œuvre en collaboration', de: 'Partner-Kooperationswerk', pt: 'Obra em colaboração', ko: '파트너 협업 작품'
  },
  'Pengalaman Kolaborasi Mitra': {
    en: 'Partner Collaboration Experience', ja: 'パートナーコラボ経験', zh: '合作伙伴协作经验', es: 'Experiencia de colaboración', ar: 'خبرة تعاون مع شريك', fr: 'Expérience de collaboration', de: 'Partner-Kooperationserfahrung', pt: 'Experiência de colaboração', ko: '파트너 협업 경험'
  },
  'Pengalaman & Prestasi': {
    en: 'Experience & Achievements', ja: '経歴・実績', zh: '经历与成就', es: 'Experiencia y Logros', ar: 'الخبرات والإنجازات', fr: 'Expériences & Réalisations', de: 'Erfahrung & Erfolge', pt: 'Experiência e Conquistas', ko: '경력 및 성과'
  },
  'Detail Lengkap': {
    en: 'Full Details', ja: '詳細', zh: '详细信息', es: 'Detalles completos', ar: 'التفاصيل الكاملة', fr: 'Détails complets', de: 'Alle Details', pt: 'Detalhes completos', ko: '상세 정보'
  },
  'Dokumentasi & Sertifikat': {
    en: 'Documentation & Certificates', ja: '資料・証明書', zh: '文档与证书', es: 'Documentación y Certificados', ar: 'التوثيق والشهادات', fr: 'Documentation & Certificats', de: 'Dokumentation & Zertifikate', pt: 'Documentação e Certificados', ko: '기록 및 인증서'
  },
  'Aktif': {
    en: 'Active', ja: '選択中', zh: '当前', es: 'Activo', ar: 'نشط', fr: 'Actif', de: 'Aktiv', pt: 'Ativo', ko: '활성'
  },
  'Hubungi & Diskusikan': {
    en: 'Contact & Discuss', ja: '連絡して相談する', zh: '联系与洽谈', es: 'Contactar y discutir', ar: 'تواصل وناقش', fr: 'Contacter & Discuter', de: 'Kontaktieren & Besprechen', pt: 'Contatar e discutir', ko: '문의 및 상담'
  },
  'Pengalaman Lainnya': {
    en: 'Other Experience', ja: 'その他の経験', zh: '其他经历', es: 'Otra experiencia', ar: 'خبرات أخرى', fr: 'Autres expériences', de: 'Weitere Erfahrungen', pt: 'Outras experiências', ko: '기타 경력'
  },
  'Dokumentasi Karir': {
    en: 'Career Documentation', ja: 'キャリア記録', zh: '职业记录', es: 'Documentación profesional', ar: 'توثيق مهني', fr: 'Parcours professionnel', de: 'Karrieredokumentation', pt: 'Documentação de carreira', ko: '경력 기록'
  },
  'Dokumentasi Pengalaman': {
    en: 'Experience Documentation', ja: '経験ドキュメント', zh: '经历文档', es: 'Documentación de experiencia', ar: 'توثيق الخبرة', fr: 'Documentation d\'expérience', de: 'Erfahrungsdokumentation', pt: 'Documentação de experiência', ko: '경력 문서'
  },
  'Bagikan Pengalaman ke Media Sosial': {
    en: 'Share Experience to Social Media', ja: '経験をSNSで共有', zh: '分享经历到社交媒体', es: 'Compartir experiencia en redes sociales', ar: 'مشاركة الخبرة على وسائل التواصل', fr: 'Partager l\'expérience sur les réseaux', de: 'Erfahrung in sozialen Medien teilen', pt: 'Compartilhar experiência nas redes sociais', ko: '소셜 미디어에 경력 공유'
  },
  'Tautan pengalaman berhasil disalin!': {
    en: 'Experience link copied!', ja: '経験リンクをコピーしました！', zh: '经历链接已复制！', es: '¡Enlace de experiencia copiado!', ar: 'تم نسخ رابط الخبرة!', fr: 'Lien de l\'expérience copié !', de: 'Erfahrungslink kopiert!', pt: 'Link da experiência copiado!', ko: '경력 링크가 복사되었습니다!'
  },
  'Ketuk untuk lihat detail & foto lengkap': {
    en: 'Tap to view details & full photos', ja: 'タップして詳細と写真を見る', zh: '点击查看详情和完整照片', es: 'Toca para ver detalles y fotos completas', ar: 'اضغط لعرض التفاصيل والصور الكاملة', fr: 'Appuyez pour voir les détails et photos', de: 'Tippen für Details & vollständige Fotos', pt: 'Toque para ver detalhes e fotos', ko: '탭하여 상세 정보 및 사진 보기'
  },
  'Belum ada riwayat pengalaman yang ditampilkan saat ini.': {
    en: 'No experience records displayed at the moment.', ja: '現在表示されている経歴はありません。', zh: '暂无展示的经历记录。', es: 'No hay registros de experiencia por ahora.', ar: 'لا توجد سجلات خبرة معروضة حالياً.', fr: 'Aucune expérience affichée pour le moment.', de: 'Derzeit keine Erfahrungen vorhanden.', pt: 'Nenhum registro de experiência exibido.', ko: '현재 표시된 경력이 없습니다.'
  },
  'Data pengalaman gagal dimuat dari Vercel Blob.': {
    en: 'Failed to load experience data.', ja: '経歴データの読み込みに失敗しました。', zh: '经历数据加载失败。', es: 'Error al cargar los datos de experiencia.', ar: 'فشل تحميل بيانات الخبرة.', fr: 'Échec du chargement des expériences.', de: 'Erfahrungsdaten konnten nicht geladen werden.', pt: 'Falha ao carregar os dados de experiência.', ko: '경력 데이터를 불러오지 못했습니다.'
  },
  'Baru saja': {
    en: 'Just now', ja: 'たった今', zh: '刚刚', es: 'Hace un momento', ar: 'الآن', fr: 'À l\'instant', de: 'Gerade eben', pt: 'Agora mesmo', ko: '방금 전'
  },
  'Pengunjung Anonim': {
    en: 'Anonymous Visitor', ja: '匿名の訪問者', zh: '匿名访客', es: 'Visitante anónimo', ar: 'زائر مجهول', fr: 'Visiteur anonyme', de: 'Anonymer Besucher', pt: 'Visitante anônimo', ko: '익명 방문자'
  },
  'Tinggalkan Pesan & Komentar': {
    en: 'Leave a Message & Comment', ja: 'メッセージ・コメントを残す', zh: '留言与评论', es: 'Deja un mensaje y comentario', ar: 'اترك رسالة وتعليقاً', fr: 'Laisser un message & commentaire', de: 'Nachricht & Kommentar hinterlassen', pt: 'Deixe uma mensagem e comentário', ko: '메시지 및 댓글 남기기'
  },
  'Sampaikan pertanyaan, kebutuhan proyek, atau komentar Anda melalui formulir di bawah.': {
    en: 'Share your questions, project needs, or comments using the form below.', ja: 'ご質問、プロジェクトのご相談、コメントを以下のフォームから送信してください。', zh: '通过下方表单分享您的问题、项目需求或评论。', es: 'Envía tus preguntas, necesidades de proyecto o comentarios usando el formulario.', ar: 'شارك أسئلتك أو متطلبات مشروعك أو تعليقاتك عبر النموذج أدناه.', fr: 'Partagez vos questions, besoins de projet ou commentaires via le formulaire ci-dessous.', de: 'Teilen Sie Ihre Fragen, Projektanforderungen oder Kommentare über das Formular mit.', pt: 'Compartilhe suas dúvidas, necessidades de projeto ou comentários no formulário abaixo.', ko: '아래 양식을 통해 질문, 프로젝트 문의 또는 댓글을 남겨주세요.'
  },
  'Nama atau nama brand kamu': {
    en: 'Your name or brand name', ja: 'お名前またはブランド名', zh: '您的姓名或品牌名称', es: 'Tu nombre o marca', ar: 'اسمك أو اسم علامتك التجارية', fr: 'Votre nom ou marque', de: 'Ihr Name oder Markenname', pt: 'Seu nome ou marca', ko: '이름 또는 브랜드명'
  },
  'Jelaskan kebutuhan proyek, pesan, atau komentar Anda...': {
    en: 'Describe your project needs, message, or comment...', ja: 'プロジェクトの内容、メッセージ、またはコメントをご記入ください...', zh: '请描述您的项目需求、留言或评论...', es: 'Describe tu proyecto, mensaje o comentario...', ar: 'صف احتياجات مشروعك أو رسالتك أو تعليقك...', fr: 'Décrivez votre projet, message ou commentaire...', de: 'Beschreiben Sie Ihr Projekt, Ihre Nachricht oder Ihren Kommentar...', pt: 'Descreva seu projeto, mensagem ou comentário...', ko: '프로젝트 내용, 메시지 또는 댓글을 입력하세요...'
  },
  'Mengirim...': {
    en: 'Sending...', ja: '送信中...', zh: '发送中...', es: 'Enviando...', ar: 'جاري الإرسال...', fr: 'Envoi...', de: 'Wird gesendet...', pt: 'Enviando...', ko: '전송 중...'
  },
  'Semua Komentar & Pesan': {
    en: 'All Comments & Messages', ja: 'すべてのコメント・メッセージ', zh: '全部评论与留言', es: 'Todos los comentarios y mensajes', ar: 'جميع التعليقات والرسائل', fr: 'Tous les commentaires & messages', de: 'Alle Kommentare & Nachrichten', pt: 'Todos os comentários e mensagens', ko: '모든 댓글 및 메시지'
  },
  'Memuat daftar komentar...': {
    en: 'Loading comments...', ja: 'コメントを読み込み中...', zh: '正在加载评论...', es: 'Cargando comentarios...', ar: 'جاري تحميل التعليقات...', fr: 'Chargement des commentaires...', de: 'Kommentare werden geladen...', pt: 'Carregando comentários...', ko: '댓글 불러오는 중...'
  },
  'Belum ada komentar yang masuk': {
    en: 'No comments yet', ja: 'まだコメントはありません', zh: '暂无评论', es: 'Aún no hay comentarios', ar: 'لا توجد تعليقات بعد', fr: 'Aucun commentaire pour le moment', de: 'Noch keine Kommentare', pt: 'Nenhum comentário ainda', ko: '아직 댓글이 없습니다'
  },
  'Jadilah yang pertama menuliskan pesan atau komentar melalui formulir di samping.': {
    en: 'Be the first to write a message or comment using the form.', ja: 'フォームから最初のメッセージやコメントを書いてみましょう。', zh: '成为第一个通过表单留言或评论的人。', es: 'Sé el primero en escribir un mensaje o comentario.', ar: 'كن أول من يكتب رسالة أو تعليقاً عبر النموذج.', fr: 'Soyez le premier à écrire un message ou commentaire.', de: 'Schreiben Sie den ersten Kommentar über das Formular.', pt: 'Seja o primeiro a escrever uma mensagem ou comentário.', ko: '양식을 통해 첫 번째 메시지나 댓글을 남겨보세요.'
  },
  'Tampilkan Lebih Sedikit (3 Terbaru)': {
    en: 'Show Less (3 Latest)', ja: '折りたたむ（最新3件）', zh: '收起（最新3条）', es: 'Mostrar menos (3 recientes)', ar: 'عرض أقل (أحدث 3)', fr: 'Afficher moins (3 récents)', de: 'Weniger anzeigen (3 neueste)', pt: 'Mostrar menos (3 recentes)', ko: '간략히 보기 (최신 3개)'
  },
  'Ngobrol Langsung di WhatsApp': {
    en: 'Chat Directly on WhatsApp', ja: 'WhatsAppで直接相談', zh: '在 WhatsApp 直接交流', es: 'Chatea directamente en WhatsApp', ar: 'تحدث مباشرة عبر واتساب', fr: 'Discuter directement sur WhatsApp', de: 'Direkt auf WhatsApp chatten', pt: 'Converse direto no WhatsApp', ko: 'WhatsApp에서 바로 상담'
  },
  'Chat di WhatsApp': {
    en: 'Chat on WhatsApp', ja: 'WhatsAppで開く', zh: '打开 WhatsApp', es: 'Abrir WhatsApp', ar: 'محادثة واتساب', fr: 'Ouvrir WhatsApp', de: 'WhatsApp öffnen', pt: 'Conversar no WhatsApp', ko: 'WhatsApp 채팅'
  },
  'Kunjungi Instagram Resmi': {
    en: 'Visit Official Instagram', ja: '公式Instagramへ', zh: '访问官方 Instagram', es: 'Visita el Instagram oficial', ar: 'زيارة إنستغرام الرسمي', fr: 'Visiter l\'Instagram officiel', de: 'Offizielles Instagram besuchen', pt: 'Visite o Instagram oficial', ko: '공식 Instagram 방문'
  },
  'Buka Instagram': {
    en: 'Open Instagram', ja: 'Instagramを開く', zh: '打开 Instagram', es: 'Abrir Instagram', ar: 'فتح إنستغرام', fr: 'Ouvrir Instagram', de: 'Instagram öffnen', pt: 'Abrir Instagram', ko: 'Instagram 열기'
  },
  'Kunjungi Threads Resmi': {
    en: 'Visit Official Threads', ja: '公式Threadsへ', zh: '访问官方 Threads', es: 'Visita el Threads oficial', ar: 'زيارة ثريدز الرسمي', fr: 'Visiter le Threads officiel', de: 'Offizielles Threads besuchen', pt: 'Visite o Threads oficial', ko: '공식 Threads 방문'
  },
  'Buka Threads': {
    en: 'Open Threads', ja: 'Threadsを開く', zh: '打开 Threads', es: 'Abrir Threads', ar: 'فتح ثريدز', fr: 'Ouvrir Threads', de: 'Threads öffnen', pt: 'Abrir Threads', ko: 'Threads 열기'
  },
  'Hubungi Lewat Email': {
    en: 'Contact via Email', ja: 'メールでお問い合わせ', zh: '通过邮件联系', es: 'Contactar por correo', ar: 'تواصل عبر البريد', fr: 'Contacter par e-mail', de: 'Per E-Mail kontaktieren', pt: 'Contatar por e-mail', ko: '이메일로 문의하기'
  },
  'Pesan Berhasil Terkirim!': {
    en: 'Message Sent Successfully!', ja: 'メッセージを送信しました！', zh: '留言发送成功！', es: '¡Mensaje enviado con éxito!', ar: 'تم إرسال الرسالة بنجاح!', fr: 'Message envoyé avec succès !', de: 'Nachricht erfolgreich gesendet!', pt: 'Mensagem enviada com sucesso!', ko: '메시지가 전송되었습니다!'
  },
  'Gagal Mengirim Pesan': {
    en: 'Failed to Send Message', ja: '送信に失敗しました', zh: '发送失败', es: 'Error al enviar el mensaje', ar: 'فشل إرسال الرسالة', fr: 'Échec de l\'envoi du message', de: 'Nachricht konnte nicht gesendet werden', pt: 'Falha ao enviar mensagem', ko: '메시지 전송 실패'
  },
  'Silakan coba lagi.': {
    en: 'Please try again.', ja: 'もう一度お試しください。', zh: '请重试。', es: 'Por favor, inténtalo de nuevo.', ar: 'يرجى المحاولة مرة أخرى.', fr: 'Veuillez réessayer.', de: 'Bitte versuchen Sie es erneut.', pt: 'Por favor, tente novamente.', ko: '다시 시도해 주세요.'
  },
  'Muat Statistik, Pengalaman & Kontak': {
    en: 'Load Stats, Experience & Contact', ja: '統計・経歴・連絡先を表示', zh: '加载统计、经历与联系', es: 'Cargar estadísticas, experiencia y contacto', ar: 'تحميل الإحصاءات والخبرات والتواصل', fr: 'Charger stats, expérience & contact', de: 'Statistiken, Erfahrung & Kontakt laden', pt: 'Carregar estatísticas, experiência e contato', ko: '통계, 경력 및 연락처 불러오기'
  },
  'Undang-Undang Perlindungan Hak Cipta': {
    en: 'Copyright Protection Law', ja: '著作権保護法', zh: '版权保护声明', es: 'Ley de Protección de Derechos de Autor', ar: 'قانون حماية حقوق النشر', fr: 'Loi sur la protection du droit d\'auteur', de: 'Urheberrechtsschutzgesetz', pt: 'Lei de Proteção de Direitos Autorais', ko: '저작권 보호법'
  },
  'Seluruh konten, desain, dan materi pada situs ini dilindungi oleh UU No. 28 Tahun 2014 tentang Hak Cipta. Dilarang menjiplak, memperbanyak, atau mendistribusikan karya tanpa izin tertulis dari ALFREELNC.': {
    en: 'All content, designs, and materials on this site are protected by Indonesian Copyright Law No. 28 of 2014. Copying, reproducing, or distributing works without written permission from ALFREELNC is prohibited.',
    ja: '本サイトのすべてのコンテンツ・デザイン・素材はインドネシア著作権法（2014年第28号）により保護されています。ALFREELNCの書面による許可なく複製・転載・配布することを禁じます。',
    zh: '本网站的所有内容、设计和素材均受印度尼西亚《2014年第28号著作权法》保护。未经 ALFREELNC 书面许可，严禁抄袭、复制或分发任何作品。',
    es: 'Todo el contenido, diseños y materiales de este sitio están protegidos por la Ley de Derechos de Autor N.° 28 de 2014. Queda prohibido copiar, reproducir o distribuir obras sin permiso escrito de ALFREELNC.',
    ar: 'جميع المحتويات والتصاميم والمواد على هذا الموقع محمية بموجب قانون حقوق النشر رقم 28 لعام 2014. يُحظر نسخ أو إعادة إنتاج أو توزيع الأعمال دون إذن خطي من ALFREELNC.',
    fr: 'Tout le contenu, les designs et les matériaux de ce site sont protégés par la loi sur le droit d\'auteur n° 28 de 2014. Toute reproduction ou distribution sans autorisation écrite d\'ALFREELNC est interdite.',
    de: 'Alle Inhalte, Designs und Materialien auf dieser Website sind durch das Urheberrechtsgesetz Nr. 28 von 2014 geschützt. Das Kopieren, Vervielfältigen oder Verbreiten ohne schriftliche Genehmigung von ALFREELNC ist untersagt.',
    pt: 'Todo o conteúdo, designs e materiais deste site são protegidos pela Lei de Direitos Autorais nº 28 de 2014. É proibido copiar, reproduzir ou distribuir obras sem permissão por escrito da ALFREELNC.',
    ko: '본 사이트의 모든 콘텐츠, 디자인 및 자료는 2014년 법률 제28호 저작권법의 보호를 받습니다. ALFREELNC의 서면 허가 없이 복제, 무단 도용 또는 배포하는 것을 금합니다.'
  },
  'Pintasan Web': {
    en: 'Quick Links', ja: 'クイックリンク', zh: '快捷导航', es: 'Enlaces rápidos', ar: 'روابط سريعة', fr: 'Liens rapides', de: 'Schnelllinks', pt: 'Links rápidos', ko: '빠른 링크'
  },
  'Kontak & Media Sosial': {
    en: 'Contact & Social Media', ja: '連絡先・SNS', zh: '联系与社交媒体', es: 'Contacto y redes sociales', ar: 'التواصل والشبكات الاجتماعية', fr: 'Contact & Réseaux sociaux', de: 'Kontakt & Soziale Medien', pt: 'Contato e redes sociais', ko: '연락처 및 소셜 미디어'
  },
  'Preferensi Cookie': {
    en: 'Cookie Preferences', ja: 'Cookie設定', zh: 'Cookie 偏好设置', es: 'Preferencias de cookies', ar: 'تفضيلات ملفات الارتباط', fr: 'Préférences des cookies', de: 'Cookie-Einstellungen', pt: 'Preferências de cookies', ko: '쿠키 설정'
  },
  'Atas': {
    en: 'Top', ja: 'トップ', zh: '顶部', es: 'Arriba', ar: 'الأعلى', fr: 'Haut', de: 'Nach oben', pt: 'Topo', ko: '맨 위로'
  },
  'Privacy Policy': {
    en: 'Privacy Policy', ja: 'プライバシーポリシー', zh: '隐私政策', es: 'Política de privacidad', ar: 'سياسة الخصوصية', fr: 'Politique de confidentialité', de: 'Datenschutzrichtlinie', pt: 'Política de privacidade', ko: '개인정보 처리방침'
  },

  // Common Tags
  '#Warna': { en: '#Color', ja: '#カラー', zh: '#色彩', es: '#Color', ar: '#لون', fr: '#Couleur', de: '#Farbe', pt: '#Cor', ko: '#색상' },
  '#Branding': { en: '#Branding', ja: '#ブランディング', zh: '#品牌', es: '#Branding', ar: '#علامة_تجارية', fr: '#Branding', de: '#Branding', pt: '#Branding', ko: '#브랜딩' },
  '#Desain2026': { en: '#Design2026', ja: '#デザイン2026', zh: '#设计2026', es: '#Diseño2026', ar: '#تصميم2026', fr: '#Design2026', de: '#Design2026', pt: '#Design2026', ko: '#디자인2026' },
  'Tren Warna, Palet Warna, Desain Grafis': {
    en: 'Color Trends, Color Palette, Graphic Design',
    ja: 'カラートレンド, カラーパレット, グラフィックデザイン',
    zh: '色彩趋势, 配色方案, 平面设计',
    es: 'Tendencias de Color, Paleta de Colores, Diseño Gráfico',
    ar: 'اتجاهات الألوان, لوحة الألوان, التصميم الجرافيكي',
    fr: 'Tendances Couleur, Palette de Couleurs, Design Graphique',
    de: 'Farbtrends, Farbpalette, Grafikdesign',
    pt: 'Tendências de Cor, Paleta de Cores, Design Gráfico',
    ko: '색상 트렌드, 색상 팔레트, 그래픽 디자인'
  },

  // Initial Insight Questions
  'Warna apa saja yang sedang mendominasi tren desain grafis & digital branding saat ini?': {
    en: 'What colors are currently dominating graphic design & digital branding trends?',
    ja: '現在、グラフィックデザインやデジタルブランディングのトレンドを支配している色はどれですか？',
    zh: '当前哪些色彩主导着平面设计与数字化品牌趋势？',
    es: '¿Qué colores dominan actualmente las tendencias de diseño gráfico y branding digital?',
    ar: 'ما هي الألوان التي تهيمن حاليًا على اتجاهات التصميم الجرافيكي والهوية الرقمية؟',
    fr: 'Quelles couleurs dominent actuellement les tendances du graphisme et du branding numérique ?',
    de: 'Welche Farben dominieren derzeit die Trends im Grafikdesign & digitalen Branding?',
    pt: 'Quais cores estão dominando as tendências de design gráfico e branding digital atualmente?',
    ko: '현재 그래픽 디자인과 디지털 브랜딩 트렌드를 지배하는 색상은 무엇인가요?'
  },
  'Bagaimana rumus 60-30-10 diterapkan dalam pemilihan warna identitas visual?': {
    en: 'How is the 60-30-10 rule applied in visual identity color selection?',
    ja: 'ビジュアルアイデンティティのカラー選定において、60-30-10の法則はどのように適用されますか？',
    zh: '在视觉识别色彩选择中，60-30-10 法则是如何应用的？',
    es: '¿Cómo se aplica la regla 60-30-10 en la selección de colores de identidad visual?',
    ar: 'كيف تُطبق قاعدة 60-30-10 في اختيار ألوان الهوية البصرية؟',
    fr: 'Comment la règle 60-30-10 est-elle appliquée dans le choix des couleurs d\'identité visuelle ?',
    de: 'Wie wird die 60-30-10-Regel bei der Farbauswahl für die visuelle Identität angewendet?',
    pt: 'Como a regra 60-30-10 é aplicada na seleção de cores da identidade visual?',
    ko: '시각적 아이デン티티 색상 선택에서 60-30-10 규칙은 어떻게 적용되나요?'
  },
  'Apa saja ciri khas utama tren desain visual dan poster kreatif terkini?': {
    en: 'What are the main characteristics of current visual design and creative poster trends?',
    ja: '最新のビジュアルデザインとクリエイティブポスターの主な特徴は何ですか？',
    zh: '当前视觉设计和创意海报的主要特征是什么？',
    es: '¿Cuáles son las características principales de las tendencias de diseño visual y carteles creativos actuales?',
    ar: 'ما هي السمات الرئيسية لأحدث اتجاهات التصميم البصري والملصقات الإبداعية؟',
    fr: 'Quelles sont les principales caractéristiques des tendances actuelles en design visuel et affiches créatives ?',
    de: 'Was sind die Hauptmerkmale aktueller Trends im visuellen Design und bei kreativen Postern?',
    pt: 'Quais são as principais características das tendências atuais de design visual e cartazes criativos?',
    ko: '최신 시각 디자인 및 창의적인 포스터 트렌드의 주요 특징은 무엇인가요?'
  },
  'Mengapa poster promosi modern lebih efektif menggunakan visual hierarki minimalis?': {
    en: 'Why are modern promo posters more effective with minimalist visual hierarchy?',
    ja: 'なぜ現代のプロモーションポスターはミニマリストな視覚的階層を用いることでより効果的になるのですか？',
    zh: '为什么现代宣传海报采用极简视觉层级更为有效？',
    es: '¿Por qué los carteles promocionales modernos son más efectivos con una jerarquía visual minimalista?',
    ar: 'لماذا تكون الملصقات الترويجية الحديثة أكثر فاعلية عند استخدام تسلسل بصري بسيط؟',
    fr: 'Pourquoi les affiches promotionnelles modernes sont-elles plus efficaces avec une hiérarchie visuelle minimaliste ?',
    de: 'Warum sind moderne Werbeposter mit minimalistischer visueller Hierarchie effektiver?',
    pt: 'Por que os cartazes promocionais modernos são mais eficazes com hierarquia visual minimalista?',
    ko: '왜 현대 프로모션 포스터는 미니멀한 시각적 계층 구조를 사용할 때 더 효과적인가요?'
  },
  'Apa langkah awal paling krusial dalam membangun identitas brand yang konsisten?': {
    en: 'What is the most crucial first step in building a consistent brand identity?',
    ja: '一貫したブランドアイデンティティを構築する上で最も重要な初期段階は何ですか？',
    zh: '建立一致的品牌识别最重要的第一步是什么？',
    es: '¿Cuál es el primer paso más crucial para construir una identidad de marca consistente?',
    ar: 'ما هي الخطوة الأولى الأكثر أهمية في بناء هوية علامة تجارية متسقة؟',
    fr: 'Quelle est la première étape la plus cruciale pour construire une identité de marque cohérente ?',
    de: 'Was ist der wichtigste erste Schritt zum Aufbau einer konsistenten Markenidentität?',
    pt: 'Qual é o primeiro passo mais crucial na construção de uma identidade de marca consistente?',
    ko: '일관된 브랜드 아이덴티티를 구축하는 데 있어 가장 중요한 첫 단계는 무엇인가요?'
  },
  'Kapan saat yang tepat bagi brand atau UMKM untuk melakukan visual redesign / rebranding?': {
    en: 'When is the right time for a brand or small business to do a visual redesign / rebranding?',
    ja: 'ブランドや中小企業がビジュアルのリデザインやリブランディングを行う適切な時期はいつですか？',
    zh: '品牌或中小微企业何时进行视觉重塑/重新品牌化最合适？',
    es: '¿Cuándo es el momento adecuado para que una marca o pyme realice un rediseño visual o rebranding?',
    ar: 'متى يكون الوقت المناسب للعلامة التجارية أو الشركات الصغيرة لإجراء إعادة تصميم بصري أو تجديد العلامة؟',
    fr: 'Quel est le bon moment pour une marque ou PME pour effectuer une refonte visuelle ou un rebranding ?',
    de: 'Wann ist der richtige Zeitpunkt für eine Marke oder ein KMU für ein visuelles Redesign / Rebranding?',
    pt: 'Quando é o momento certo para uma marca ou pequena empresa fazer um redesign visual ou rebranding?',
    ko: '브랜드나 중소기업이 시각적 리디자인이나 리브랜딩을 진행하기에 적절한 시기는 언제인가요?'
  },
  'Bagaimana alur pemesanan jasa desain poster dan visual branding di Alfreelnc?': {
    en: 'What is the ordering process for poster design and visual branding at Alfreelnc?',
    ja: 'Alfreelncでのポスターデザインおよびビジュアルブランディングの注文手順はどうなっていますか？',
    zh: '在 Alfreelnc 订购海报设计和视觉识别服务的流程是怎样的？',
    es: '¿Cómo es el proceso de pedido de diseño de carteles y branding visual en Alfreelnc?',
    ar: 'كيف تتم عملية طلب خدمات تصميم الملصقات والهوية البصرية في Alfreelnc؟',
    fr: 'Quel est le processus de commande pour la création d\'affiches et le branding visuel chez Alfreelnc ?',
    de: 'Wie läuft der Bestellprozess für Posterdesign und visuelles Branding bei Alfreelnc ab?',
    pt: 'Como é o processo de pedido de serviços de design de cartaz e branding visual na Alfreelnc?',
    ko: 'Alfreelnc에서 포스터 디자인 및 시각적 브랜딩 서비스를 주문하는 절차는 어떻게 되나요?'
  },

  // Initial Project Titles & Descriptions
  'Idul Fitri': {
    en: 'Eid Mubarak Greetings', ja: 'イード・アル＝フィトル', zh: '开斋节贺图', es: 'Felicitaciones de Eid', ar: 'عيد الفطر المبارك', fr: 'Célébration de l\'Aïd', de: 'Zuckerfest-Design', pt: 'Celebração do Eid', ko: '이드 무바라크'
  },
  'Desain ucapan Idul Fitri yang bernuansa hangat, elegan, dan estetik untuk media sosial.': {
    en: 'Eid Mubarak greeting design with a warm, elegant, and aesthetic touch for social media.',
    ja: 'ソーシャルメディア向けの温かみがあり、エレガントで美しいイードのグリーティングデザイン。',
    zh: '为社交媒体设计的开斋节祝福，充满温暖、优雅与唯美质感。',
    es: 'Diseño de saludo de Eid con un toque cálido, elegante y estético para redes sociales.',
    ar: 'تصميم تهنئة عيد الفطر بلمسة دافئة وأنيقة وجذابة لوسائل التواصل الاجتماعي.',
    fr: 'Conception de vœux pour l\'Aïd avec une touche chaleureuse, élégante et esthétique pour les réseaux sociaux.',
    de: 'Festtagsgrüße mit warmen, eleganten und ästhetischen Nuancen für soziale Medien.',
    pt: 'Design de saudações do Eid com toque caloroso, elegante e estético para redes sociais.',
    ko: '소셜 미디어를 위한 따뜻하고 우아하며 미적인 감각의 이드 축하 디자인.'
  },
  'HUT RI-81 ': {
    en: 'Independence Day Poster', ja: '独立記念日ポスター', zh: '独立日海报', es: 'Póster Día de la Independencia', ar: 'ملصق عيد الاستقلال', fr: 'Affiche de la Fête Nationale', de: 'Unabhängigkeitstag-Poster', pt: 'Cartaz do Dia da Independência', ko: '독립기념일 포스터'
  },
  'Nike Air Max 270 React': {
    en: 'Nike Air Max 270 React', ja: 'Nike Air Max 270 React', zh: 'Nike Air Max 270 React', es: 'Nike Air Max 270 React', ar: 'نايكي إير ماكس 270 رياكت', fr: 'Nike Air Max 270 React', de: 'Nike Air Max 270 React', pt: 'Nike Air Max 270 React', ko: '나이키 에어 맥스 270 리액트'
  },
  'Desain poster promosi sepatu Nike Air Max 270 React dengan gaya modern, dinamis, dan visual kontras yang kuat.': {
    en: 'Promo poster design for Nike Air Max 270 React sneakers with modern, dynamic style and bold visual contrast.',
    ja: 'モダンでダイナミックなスタイルと強い視覚的コントラストを備えたNike Air Max 270 Reactの販促ポスターデザイン。',
    zh: 'Nike Air Max 270 React 运动鞋宣传海报设计，风格现代、动感，视觉对比鲜明。',
    es: 'Diseño de cartel promocional para zapatillas Nike Air Max 270 React con estilo moderno, dinámico y fuerte contraste visual.',
    ar: 'تصميم ملصق ترويجي لحذاء نايكي إير ماكس 270 رياكت بأسلوب عصري وديناميكي وتباين بصري قوي.',
    fr: 'Design d\'affiche promotionnelle pour les baskets Nike Air Max 270 React avec un style moderne, dynamique et un fort contraste visuel.',
    de: 'Werbeposter-Design für Nike Air Max 270 React Sneakers im modernen, dynamischen Stil mit starkem Kontrast.',
    pt: 'Design de cartaz promocional para tênis Nike Air Max 270 React com estilo moderno, dinâmico e forte contraste visual.',
    ko: '현대적이고 역동적인 스타일과 강렬한 시각적 대비를 갖춘 나이키 에어 맥스 270 리액트 스니커즈 프로모션 포스터 디자인.'
  },
  'TRAVEL TO INDONESIA': {
    en: 'Travel to Indonesia Promo', ja: 'インドネシア観光ポスター', zh: '印度尼西亚旅游宣传', es: 'Viaja a Indonesia', ar: 'سافر إلى إندونيسيا', fr: 'Voyage en Indonésie', de: 'Reise nach Indonesien', pt: 'Viaje para a Indonésia', ko: '인도네시아 여행 프로모션'
  },
  'Desain poster Promosi paket Traveling maskapai Garuda Airlines': {
    en: 'Promo poster design for Garuda Airlines travel package.',
    ja: 'ガルーダ航空の旅行パッケージプロモーションポスターデザイン。',
    zh: '印尼鹰航旅游套餐宣传海报设计。',
    es: 'Diseño de cartel promocional para paquete de viaje de Garuda Airlines.',
    ar: 'تصميم ملصق ترويجي لباقة السفر لشركة طيران غارودا.',
    fr: 'Conception d\'affiche promotionnelle pour le forfait voyage de Garuda Airlines.',
    de: 'Werbeposter-Design für das Reisepaket der Fluggesellschaft Garuda Airlines.',
    pt: 'Design de cartaz promocional para pacote de viagem da Garuda Airlines.',
    ko: '가루다 인도네시아 항공 여행 패키지 프로모션 포스터 디자인.'
  },
  'Simple Design but impact': {
    en: 'Simple Yet Impactful Design', ja: 'シンプルだがインパクトのあるデザイン', zh: '极简却震撼的设计', es: 'Diseño Simple pero de Gran Impacto', ar: 'تصميم بسيط لكنه مؤثر', fr: 'Design Simple mais Percutant', de: 'Einfaches, aber wirkungsvolles Design', pt: 'Design Simples mas de Alto Impacto', ko: '단순하지만 강렬한 디자인'
  },
  'Desain feed Instagram simpel tapi berdampak dengan visual tipografi yang kuat dan proporsi warna harmonis.': {
    en: 'Simple yet impactful Instagram feed design with strong visual typography and harmonious color proportions.',
    ja: '力強いタイポグラフィと調和のとれた色彩比率を備えた、シンプルながらインパクトのあるInstagramフィードデザイン。',
    zh: '具有强烈排版视觉冲击力和和谐色彩比例的极简 Instagram 动态设计。',
    es: 'Diseño de feed de Instagram simple pero impactante con tipografía visual fuerte y proporciones de color armoniosas.',
    ar: 'تصميم منشور إنستغرام بسيط لكنه مؤثر مع طباعة بصرية قوية وتناسب لوني متناغم.',
    fr: 'Conception de feed Instagram simple mais percutant avec une typographie visuelle forte et des proportions de couleurs harmonieuses.',
    de: 'Einfaches, aber wirkungsvolles Instagram-Feed-Design mit ausdrucksstarker Typografie und harmonischer Farbgebung.',
    pt: 'Design de feed do Instagram simples mas impactante com tipografia marcante e proporções harmoniosas de cor.',
    ko: '강렬한 타이ポ그래피와 조화로운 색상 비율을 갖춘 단순하지만 임팩트 있는 인스타그램 피드 디자인.'
  },
  'Idul Fitri Story': {
    en: 'Eid Mubarak Story', ja: 'イード・アル＝フィトル ストーリー', zh: '开斋节快拍设计', es: 'Historia de Eid Mubarak', ar: 'قصة عيد الفطر', fr: 'Story de l\'Aïd', de: 'Zuckerfest Story-Format', pt: 'Story do Eid Mubarak', ko: '이드 무바라크 스토리'
  },
  'Coffee Brand Identity': {
    en: 'Coffee Brand Identity', ja: 'コーヒーブランドアイデンティティ', zh: '咖啡品牌视觉识别', es: 'Identidad de Marca de Café', ar: 'هوية علامة تجارية للقهوة', fr: 'Identité de Marque de Café', de: 'Kaffeemarken-Identität', pt: 'Identidade de Marca de Café', ko: '커피 브랜드 아이デン티티'
  },
  'Minimalist 3D Studio': {
    en: 'Minimalist 3D Studio', ja: 'ミニマリスト3Dスタジオ', zh: '极简 3D 工作室', es: 'Estudio 3D Minimalista', ar: 'استوديو ثلاثي الأبعاد بسيط', fr: 'Studio 3D Minimaliste', de: 'Minimalistisches 3D-Studio', pt: 'Estúdio 3D Minimalista', ko: '미니멀 3D 스튜디오'
  }
};

// Pre-build lowercase lookup map for instant O(1) dictionary hits
const BUILTIN_LOWER = new Map<string, Partial<Record<LanguageCode, string>>>();
for (const [k, v] of Object.entries(BUILTIN_TRANSLATIONS)) {
  BUILTIN_LOWER.set(k.trim().toLowerCase(), v);
}

// In-memory runtime translation cache
const memoryCache = new Map<string, string>();
const failedCache = new Map<string, number>();
const FAILED_RETRY_MS = 60_000;

// Short deterministic FNV-1a hash for safe localStorage keys on long paragraphs
function hashText(str: string): string {
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(36)}${(h1 >>> 0).toString(36)}_${str.length}`;
}

function getCacheKey(lang: string, text: string): string {
  return `app_t2_${lang}_${hashText(text.trim())}`;
}

// Debounced global update emitter so React batches re-renders smoothly
let notifyTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleTranslationNotify() {
  if (typeof window === 'undefined' || notifyTimer !== null) return;
  notifyTimer = setTimeout(() => {
    notifyTimer = null;
    window.dispatchEvent(new CustomEvent('app_translation_updated'));
  }, 16);
}

// Track active batch state so LanguageProvider can hold the transition curtain until all strings finish
const pendingQueuesByLang = new Map<LanguageCode, Set<string>>();
const flushTimersByLang = new Map<LanguageCode, ReturnType<typeof setTimeout>>();
const activeBatchFlushes = new Map<LanguageCode, Promise<void>>();
const batchWaiters = new Map<LanguageCode, Set<() => void>>();

// Concurrency limiter queue so switching language never floods external APIs
const MAX_CONCURRENT = 6;
let activeCount = 0;
const taskQueue: Array<() => void> = [];

function runWithConcurrency<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const execute = () => {
      activeCount++;
      fn()
        .then(resolve, reject)
        .finally(() => {
          activeCount--;
          const next = taskQueue.shift();
          if (next) next();
        });
    };
    if (activeCount < MAX_CONCURRENT) {
      execute();
    } else {
      taskQueue.push(execute);
    }
  });
}

// Skip pure numbers, emails, URLs, symbols, or whitespace
function isNonTranslatable(text: string): boolean {
  const t = text.trim();
  if (!t || t.length < 2) return true;
  if (/^[\d\s+\-.,:;!?/\\|@#$%^&*()[\]{}<>=~`'"]+$/.test(t)) return true;
  if (/^https?:\/\/\S+$/i.test(t)) return true;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return true;
  return false;
}

export function getCachedTranslation(text: string, lang: LanguageCode): string | null {
  if (!text || lang === 'id') return text;
  const trimmed = text.trim();
  if (!trimmed) return text;
  if (isNonTranslatable(trimmed)) return trimmed;

  // 1. In-memory cache
  const memKey = `${lang}::${trimmed}`;
  const memHit = memoryCache.get(memKey);
  if (memHit !== undefined) return memHit;

  // 2. Built-in curated dictionary (instant O(1))
  const directDict = BUILTIN_TRANSLATIONS[trimmed]?.[lang];
  if (directDict) {
    memoryCache.set(memKey, directDict);
    return directDict;
  }
  const lowerDict = BUILTIN_LOWER.get(trimmed.toLowerCase())?.[lang];
  if (lowerDict) {
    memoryCache.set(memKey, lowerDict);
    return lowerDict;
  }

  // 3. Persistent localStorage cache
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(getCacheKey(lang, trimmed));
      if (stored) {
        memoryCache.set(memKey, stored);
        return stored;
      }
    } catch {}
  }

  return null;
}

export function saveCachedTranslation(text: string, lang: LanguageCode, translated: string) {
  if (!text || !translated || lang === 'id') return;
  const trimmed = text.trim();
  const memKey = `${lang}::${trimmed}`;
  memoryCache.set(memKey, translated);

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(getCacheKey(lang, trimmed), translated);
    } catch {
      // Ignore quota exceeded errors gracefully
    }
  }
}

// Split long text into chunks preserving line breaks so GTX URL stays compact
function splitTextIntoChunks(text: string, maxLen = 900): string[] {
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  const paragraphs = text.split(/(\n+)/);
  let current = '';

  for (const part of paragraphs) {
    if ((current + part).length <= maxLen) {
      current += part;
      continue;
    }
    if (current) {
      chunks.push(current);
      current = '';
    }
    if (part.length <= maxLen) {
      current = part;
    } else {
      const sentences = part.split(/(?<=[.!?])\s+/);
      for (const sentence of sentences) {
        if ((current + (current ? ' ' : '') + sentence).length <= maxLen) {
          current += (current ? ' ' : '') + sentence;
        } else {
          if (current) chunks.push(current);
          if (sentence.length <= maxLen) {
            current = sentence;
          } else {
            for (let i = 0; i < sentence.length; i += maxLen) {
              chunks.push(sentence.slice(i, i + maxLen));
            }
            current = '';
          }
        }
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

const GTX_LANG_MAP: Record<LanguageCode, string> = {
  id: 'id',
  en: 'en',
  ja: 'ja',
  zh: 'zh-CN',
  es: 'es',
  ar: 'ar',
  fr: 'fr',
  de: 'de',
  pt: 'pt',
  ko: 'ko',
};

const MYMEMORY_LANG_MAP: Record<LanguageCode, string> = {
  id: 'id-ID',
  en: 'en-GB',
  ja: 'ja-JP',
  zh: 'zh-CN',
  es: 'es-ES',
  ar: 'ar-SA',
  fr: 'fr-FR',
  de: 'de-DE',
  pt: 'pt-PT',
  ko: 'ko-KR',
};

async function translateChunkViaGtx(chunk: string, targetLang: LanguageCode): Promise<string | null> {
  try {
    const tl = GTX_LANG_MAP[targetLang] || targetLang;
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(chunk)}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
    const translated = data[0]
      .map((seg: unknown) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
      .join('');
    return translated.trim().length > 0 ? translated : null;
  } catch {
    return null;
  }
}

async function translateChunkViaMyMemory(chunk: string, targetLang: LanguageCode): Promise<string | null> {
  if (chunk.length > 480) return null;
  try {
    const targetCode = MYMEMORY_LANG_MAP[targetLang] || targetLang;
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=id|${targetCode}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    const translated = json?.responseData?.translatedText;
    if (
      translated &&
      typeof translated === 'string' &&
      !translated.includes('MYMEMORY WARNING') &&
      !translated.includes('INVALID LANGUAGE')
    ) {
      return translated;
    }
    return null;
  } catch {
    return null;
  }
}

// Active in-flight requests to avoid duplicating calls
const inFlightRequests = new Map<string, Promise<string>>();

async function translateSingleInternal(trimmed: string, targetLang: LanguageCode): Promise<boolean> {
  const requestKey = `${targetLang}::${trimmed}`;
  const chunks = splitTextIntoChunks(trimmed, 900);
  const results: string[] = [];
  let anyTranslated = false;

  for (const chunk of chunks) {
    if (!chunk.trim()) {
      results.push(chunk);
      continue;
    }
    let translatedChunk = await translateChunkViaGtx(chunk, targetLang);
    if (!translatedChunk) {
      translatedChunk = await translateChunkViaMyMemory(chunk, targetLang);
    }
    if (translatedChunk) {
      anyTranslated = true;
      results.push(translatedChunk);
    } else {
      results.push(chunk);
    }
  }

  if (anyTranslated) {
    const combined = results.join('');
    failedCache.delete(requestKey);
    saveCachedTranslation(trimmed, targetLang, combined);
    return true;
  }

  failedCache.set(requestKey, Date.now());
  return false;
}

export async function fetchDynamicTranslation(
  text: string,
  targetLang: LanguageCode,
  silent = false
): Promise<string> {
  if (!text || targetLang === 'id') return text;
  const trimmed = text.trim();
  if (!trimmed || isNonTranslatable(trimmed)) return text;

  const cached = getCachedTranslation(trimmed, targetLang);
  if (cached !== null) return cached;

  const requestKey = `${targetLang}::${trimmed}`;
  const lastFailed = failedCache.get(requestKey);
  if (lastFailed && Date.now() - lastFailed < FAILED_RETRY_MS) {
    return text;
  }

  const existing = inFlightRequests.get(requestKey);
  if (existing) return existing;

  const promise = runWithConcurrency(async () => {
    const ok = await translateSingleInternal(trimmed, targetLang);
    if (ok && !silent) {
      scheduleTranslationNotify();
    }
    return getCachedTranslation(trimmed, targetLang) || text;
  });

  inFlightRequests.set(requestKey, promise);
  try {
    return await promise;
  } finally {
    inFlightRequests.delete(requestKey);
  }
}

function buildLineBatches(items: string[], maxChars = 1600, maxItems = 20): { batches: string[][]; singles: string[] } {
  const batches: string[][] = [];
  const singles: string[] = [];
  let current: string[] = [];
  let currentLen = 0;

  for (const item of items) {
    // Keep multi-line or very long strings as individual requests to keep line mapping exact
    if (item.includes('\n') || item.length > 650) {
      singles.push(item);
      continue;
    }
    const nextLen = currentLen + item.length + (current.length > 0 ? 1 : 0);
    if (current.length >= maxItems || (current.length > 0 && nextLen > maxChars)) {
      batches.push(current);
      current = [item];
      currentLen = item.length;
    } else {
      current.push(item);
      currentLen = nextLen;
    }
  }
  if (current.length > 0) batches.push(current);
  return { batches, singles };
}

async function translateLineBatch(batch: string[], targetLang: LanguageCode): Promise<void> {
  if (batch.length === 1) {
    await runWithConcurrency(() => translateSingleInternal(batch[0], targetLang));
    return;
  }

  const joined = batch.join('\n');
  const translated = await runWithConcurrency(() => translateChunkViaGtx(joined, targetLang));

  if (translated) {
    const lines = translated.split(/\r?\n/);
    if (lines.length === batch.length) {
      for (let i = 0; i < batch.length; i++) {
        const src = batch[i];
        const dst = lines[i].trim();
        if (dst) {
          failedCache.delete(`${targetLang}::${src}`);
          saveCachedTranslation(src, targetLang, dst);
        }
      }
      return;
    }
  }

  // Rare fallback when GTX alters line count: translate each item individually in parallel
  await Promise.all(
    batch.map((item) => runWithConcurrency(() => translateSingleInternal(item, targetLang)))
  );
}

export function hasPendingTranslations(lang: LanguageCode): boolean {
  if (lang === 'id') return false;
  const queued = pendingQueuesByLang.get(lang);
  if (queued && queued.size > 0) return true;
  if (activeBatchFlushes.has(lang)) return true;
  return false;
}

export function flushPendingTranslations(targetLang: LanguageCode): Promise<void> {
  if (targetLang === 'id') return Promise.resolve();

  const existingTimer = flushTimersByLang.get(targetLang);
  if (existingTimer) {
    clearTimeout(existingTimer);
    flushTimersByLang.delete(targetLang);
  }

  const existingFlush = activeBatchFlushes.get(targetLang);
  if (existingFlush) return existingFlush;

  const queued = pendingQueuesByLang.get(targetLang);
  if (!queued || queued.size === 0) {
    return Promise.resolve();
  }

  const items = Array.from(queued).filter((text) => {
    if (getCachedTranslation(text, targetLang) !== null) return false;
    const reqKey = `${targetLang}::${text}`;
    const lastFailed = failedCache.get(reqKey);
    if (lastFailed && Date.now() - lastFailed < FAILED_RETRY_MS) return false;
    return true;
  });
  queued.clear();

  if (items.length === 0) {
    return Promise.resolve();
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('app_translation_batch_start', { detail: { lang: targetLang, count: items.length } }));
  }

  const flushPromise = (async () => {
    try {
      const { batches, singles } = buildLineBatches(items);
      await Promise.all([
        ...batches.map((b) => translateLineBatch(b, targetLang)),
        ...singles.map((s) => fetchDynamicTranslation(s, targetLang, true)),
      ]);
    } finally {
      activeBatchFlushes.delete(targetLang);

      // Emit a single atomic update so every translated label swaps simultaneously in one frame
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('app_translation_updated'));
      }

      // If more uncached strings appeared while this batch ran, drain them too before firing done
      const remaining = pendingQueuesByLang.get(targetLang);
      if (remaining && remaining.size > 0) {
        await flushPendingTranslations(targetLang);
        return;
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('app_translation_batch_done', { detail: { lang: targetLang } }));
      }
      const waiters = batchWaiters.get(targetLang);
      if (waiters) {
        waiters.forEach((fn) => fn());
        waiters.clear();
      }
    }
  })();

  activeBatchFlushes.set(targetLang, flushPromise);
  return flushPromise;
}

export function waitForPendingTranslations(targetLang: LanguageCode, timeoutMs = 12000): Promise<void> {
  if (targetLang === 'id') return Promise.resolve();
  if (!hasPendingTranslations(targetLang)) return Promise.resolve();

  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      const set = batchWaiters.get(targetLang);
      if (set) set.delete(done);
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    let set = batchWaiters.get(targetLang);
    if (!set) {
      set = new Set();
      batchWaiters.set(targetLang, set);
    }
    set.add(done);
    void flushPendingTranslations(targetLang);
  });
}

function enqueueDynamicTranslation(trimmed: string, targetLang: LanguageCode) {
  let set = pendingQueuesByLang.get(targetLang);
  if (!set) {
    set = new Set();
    pendingQueuesByLang.set(targetLang, set);
  }
  set.add(trimmed);

  if (!flushTimersByLang.has(targetLang)) {
    const timer = setTimeout(() => {
      flushTimersByLang.delete(targetLang);
      void flushPendingTranslations(targetLang);
    }, 24);
    flushTimersByLang.set(targetLang, timer);
  }
}

/**
 * Synchronous translate helper with atomic batched fetch.
 * - Returns cached/curated translation immediately.
 * - While an uncached string is being translated, returns '' so untranslated Indonesian
 *   text is NEVER flashed before the target language is ready.
 * - Only falls back to original text if translation genuinely failed (e.g. offline).
 */
export function translateDynamicSync(text: string, targetLang: LanguageCode): string {
  if (!text || targetLang === 'id') return text;
  const trimmed = text.trim();
  if (!trimmed || isNonTranslatable(trimmed)) return text;

  const cached = getCachedTranslation(trimmed, targetLang);
  if (cached !== null) {
    const leadMatch = text.match(/^\s*/)?.[0] || '';
    const trailMatch = text.match(/\s*$/)?.[0] || '';
    return `${leadMatch}${cached}${trailMatch}`;
  }

  const requestKey = `${targetLang}::${trimmed}`;
  const lastFailed = failedCache.get(requestKey);
  if (lastFailed && Date.now() - lastFailed < FAILED_RETRY_MS) {
    return text;
  }

  enqueueDynamicTranslation(trimmed, targetLang);
  return '';
}

/**
 * Translates HTML content safely by splitting around tags and only translating text segments,
 * keeping links, bolding, line breaks, and lists intact.
 */
export function translateHtmlSync(html: string, targetLang: LanguageCode): string {
  if (!html || targetLang === 'id') return html;
  if (!html.includes('<')) return translateDynamicSync(html, targetLang);

  return html.replace(/(>|^)([^<]+)(?=<|$)/g, (full, prefix: string, textSegment: string) => {
    const trimmed = textSegment.trim();
    if (!trimmed || isNonTranslatable(trimmed)) return full;
    const translated = translateDynamicSync(textSegment, targetLang);
    return `${prefix}${translated}`;
  });
}
