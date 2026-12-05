const toArabicNumber = (value) => Number(value).toLocaleString('ar-EG')

function createDates() {
  const result = []
  const date = new Date()
  date.setDate(date.getDate() + 1)
  while (result.length < 4) {
    // Friday and Saturday are treated as weekends in this local preview.
    if (date.getDay() !== 5 && date.getDay() !== 6) {
      const value = new Date(date)
      const id = `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
      const dateIndex = result.length
      const slots = [
        { id: '09:30', label: '٩:٣٠ ص', available: dateIndex !== 0 },
        { id: '10:00', label: '١٠:٠٠ ص', available: dateIndex !== 0 },
        { id: '10:30', label: '١٠:٣٠ ص', available: dateIndex !== 0 },
        { id: '11:00', label: '١١:٠٠ ص', available: false },
        { id: '11:30', label: '١١:٣٠ ص', available: dateIndex !== 0 },
        { id: '12:00', label: '١٢:٠٠ م', available: dateIndex !== 0 },
        { id: '12:30', label: '١٢:٣٠ م', available: dateIndex !== 0 },
        { id: '13:00', label: '١:٠٠ م', available: false },
      ]
      if (dateIndex === 1) {
        slots[0].crowd = {
          percentage: 45,
          label: 'متوسط',
          tone: 'medium',
          summary: 'هذا الموعد متاح، وحالة الازدحام متوسطة حسب بيانات المعاينة.',
          waitingStudents: 8,
          averageMinutes: 9,
          activeWindows: 3,
        }
        slots[0].smartRouting = {
          enabled: true,
          recommendation: 'تم ترشيح أسرع شباك لهذا الموعد.',
          recommendedWindowId: 'window-3',
          helpText: 'تم تحديث اقتراح الشباك حسب بيانات الموعد المحدد.',
        }
      }
      result.push({
        id,
        weekday: value.toLocaleDateString('ar-EG', { weekday: 'long' }),
        day: toArabicNumber(value.getDate()),
        month: value.toLocaleDateString('ar-EG', { month: 'long' }),
        shortMonth: value.toLocaleDateString('ar-EG', { month: 'short' }),
        availabilityLabel: dateIndex === 0 ? 'مكتمل' : 'متاح للحجز',
        availabilityMessage: 'عذرًا، لا يوجد موعد متاح حاليًا لهذه الخدمة',
        availabilityDescription: 'جميع الفترات اكتملت في هذا اليوم. اختر أقرب موعد متاح للمتابعة.',
        statusLabel: 'لا توجد فترات متاحة في اليوم المحدد',
        ...(dateIndex === 0 ? { crowd: {
          percentage: 0,
          label: 'مغلق',
          tone: 'high',
          summary: 'اكتملت مواعيد هذا اليوم. اختر موعدًا متاحًا في يوم آخر.',
          waitingStudents: 0,
          averageMinutes: null,
          activeWindows: 0,
        } } : {}),
        slots,
      })
    }
    date.setDate(date.getDate() + 1)
  }
  return result
}

// معاينة مؤقتة للشكل فقط. تستبدل هذه البيانات بردّ خدمة المواعيد والازدحام والتوجيه الذكي من الـBackend.
export function createBookingDemoData() {
  return {
    serviceInfo: {
      expectedDuration: '١٠ دقائق',
      location: 'المبنى الرئيسي • الطابق الأرضي • شؤون الطلاب',
      fee: '٠ ج.م',
      paymentMethod: 'دفع إلكتروني / كوني',
    },
    crowd: {
      percentage: 33,
      label: 'منخفض',
      summary: 'الوقت الحالي مناسب؛ اختر الشباك الأقل ازدحامًا لتقليل مدة الانتظار.',
      waitingStudents: 5,
      averageMinutes: 12,
      activeWindows: 4,
    },
    smartRouting: {
      enabled: true,
      recommendation: 'التوجيه الذكي يساعدك في الوصول لأسرع شباك متاح.',
      recommendedWindowId: 'window-1',
    },
    dates: createDates(),
    windows: [
      { id: 'window-1', name: 'شباك ١', department: 'شؤون الطلاب والقيود', waiting: 5, averageMinutes: 5, load: 'منخفض', available: true },
      { id: 'window-2', name: 'شباك ٢', department: 'المعاملات المالية والخزينة', waiting: 8, averageMinutes: 12, load: 'متوسط', available: true },
      { id: 'window-3', name: 'شباك ٣ (السريع)', department: 'الخدمات السريعة والاستعلام', waiting: 1, averageMinutes: 3, load: 'منخفض جدًا', available: true },
      { id: 'window-4', name: 'شباك ٤', department: 'التسجيل والإرشاد', waiting: 11, averageMinutes: 18, load: 'مرتفع', available: true },
    ],
  }
}
