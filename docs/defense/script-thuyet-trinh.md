# Script thuyết trình HRHelper

> Script này đi theo bộ slide 21 trang trong `docs/defense`, bản ngày 25/12/2026. Phần nói dài khoảng 14 phút, chưa tính demo.
>
> **Cách dùng:** phần **Lời nói** đọc được gần như nguyên văn. Phần **Nếu thầy hỏi** chỉ để chuẩn bị, không đọc lên.
> Chữ *(in nghiêng trong ngoặc)* là việc cần làm, ví dụ chỉ vào hình.

## Thời lượng

| Slide | Nội dung | Thời gian nói |
|---|---|---|
| 1 | Mở đầu | 25 giây |
| 2 | Thành viên và đóng góp | 20 giây |
| 3 | Nội dung | 10 giây |
| 4 | Bài toán | 1 phút |
| 5 | Bảy use case | 25 giây |
| 6 | Use case 1: Hồ sơ nhân viên | 1 phút |
| 7 | Use case 2: Cơ cấu tổ chức | 35 giây |
| 8 | Use case 3 và 4: Bốn bước của một đơn nghỉ | 1 phút |
| 9 | Use case 3 và 4: Sơ đồ trạng thái | 50 giây |
| 10 | Use case 5: Kho tài liệu | 30 giây |
| 11 | Use case 6: Trợ lý AI | 1 phút 10 giây |
| 12 | Use case 7: Lịch sử thao tác | 35 giây |
| 13 | Kiến trúc phần mềm | 1 phút |
| 14 | Bảo mật | 1 phút |
| 15 | Môi trường staging trên AWS | 55 giây |
| 16 | Số liệu: Khả năng chịu tải | 45 giây |
| 17 | Số liệu: Thời gian phản hồi | 30 giây |
| 18 | Số liệu: Phục hồi, kiểm thử và chi phí | 45 giây |
| 19 | Kết quả và hạn chế | 1 phút |
| 20 | Demo trực tiếp | 10 giây |
| 21 | Kết thúc | 20 giây |

Thời gian là ước tính ở tốc độ khoảng 165 tiếng mỗi phút. Bạn nên đọc thử một lần và bấm giờ.

**Nếu chỉ có khoảng 9 phút:** nói đủ slide 1, 4, 6, 8, 11, 13, 15, 19. Các slide còn lại chỉ nói câu in đậm.

---

## Slide 1 – Mở đầu

**Lời nói:**

Em chào thầy và các bạn. Chúng em là nhóm 9, gồm Phạm Xuân Dương, Trần Gia Bảo, Vũ Thị Ngọc Thanh và Vũ Khánh Duy.

Hôm nay nhóm em xin trình bày đề tài HRHelper. Đây là nền tảng quản trị nhân sự nội bộ dành cho doanh nghiệp, do nhóm tự xây dựng và triển khai trên đám mây AWS.

---

## Slide 2 – Thành viên và đóng góp

**Lời nói:**

**Nhóm em chia việc theo chuyên môn, mỗi người phụ trách một mảng.** *(Chỉ lần lượt từng hàng.)*

Bạn Dương là nhóm trưởng, phụ trách kiến trúc và lập trình. Bạn Bảo phụ trách hạ tầng đám mây và quy trình triển khai. Bạn Thanh phụ trách quy tắc nghiệp vụ và phân quyền. Bạn Duy phụ trách kiểm thử và đo tải.

*(Người nói đổi tên mình thành "em".)*

**Nếu thầy hỏi "Sao chỉ một người viết mã nguồn?":** Dạ, ban đầu nhóm em chia phần lập trình cho cả bốn người, nhưng ba module chưa có tiến độ. Từ tuần 7, nhóm em giao phần lập trình cho một người để mã nguồn thống nhất và kịp tiến độ. Ba bạn còn lại phụ trách nghiệp vụ, hạ tầng và kiểm thử. Quyết định này được ghi trong ADR-11.

---

## Slide 3 – Nội dung

**Lời nói:**

**Bài trình bày gồm năm phần: bài toán, nghiệp vụ, thiết kế, vận hành và kết quả.** Sau đó nhóm em sẽ demo trực tiếp.

---

## Slide 4 – Bài toán

**Lời nói:**

Nhóm em giả định một doanh nghiệp có khoảng 2.000 nhân viên, làm việc ở 3 văn phòng, và đang quản lý nhân sự bằng Excel và email.

Cách làm này gây ra bốn vấn đề. Hồ sơ nằm rải rác nên dễ sai lệch. Đơn nghỉ gửi qua email dễ thất lạc và mất khoảng 3 ngày để xử lý. Số ngày phép tính bằng tay nên dễ nhầm. Và nghiêm trọng nhất, số căn cước và lương nằm trong file dùng chung nên dễ bị lộ.

Từ đó nhóm em đặt ra bốn mục tiêu: mỗi nhân viên có một hồ sơ và đúng một người quản lý, đơn nghỉ được duyệt trong chưa đầy một ngày làm việc, mọi thao tác nhạy cảm đều để lại dấu vết, và nhân viên tự tra cứu được thông tin.

**Trong các nghiệp vụ, nhóm em chọn nghỉ phép làm trọng tâm, rồi xây các chức năng khác xung quanh.**

**Chuyển ý:** Sau đây là những gì hệ thống làm được.

**Nếu thầy hỏi "Số liệu này lấy ở đâu?":** Dạ, đây là doanh nghiệp giả định. Nhóm em đặt ra quy mô này để có căn cứ tính tải và chọn kiến trúc, chứ không phải số khảo sát thật.

---

## Slide 5 – Bảy use case

**Lời nói:**

**Hệ thống có bảy use case và phục vụ bốn vai trò: nhân viên, quản lý, HR và quản trị viên.**

Hồ sơ và cơ cấu tổ chức là phần nền. Tạo đơn và duyệt đơn nghỉ là luồng chính. Kho tài liệu, trợ lý AI và lịch sử thao tác là phần hỗ trợ.

**Chuyển ý:** Em xin đi lần lượt từng use case, bắt đầu từ hồ sơ nhân viên.

---

## Slide 6 – Use case 1: Hồ sơ nhân viên

**Lời nói:**

Use case đầu tiên đưa hồ sơ về một chỗ thay cho Excel. Rủi ro lớn nhất ở đây là lộ dữ liệu cá nhân.

**Vì vậy, cùng một hồ sơ nhưng mỗi người chỉ thấy phần mình được phép xem.** *(Chỉ vào ô bên trái.)* Nhân viên xem được hồ sơ của mình, kể cả lương và tài khoản ngân hàng, riêng số căn cước thì chỉ HR xem được. Đồng nghiệp và quản trị viên chỉ thấy thông tin danh bạ. Quản lý thấy thêm thông tin cá nhân và công việc của cấp dưới, nhưng không thấy lương. HR xem và sửa được toàn bộ.

Khi nhân viên muốn sửa hồ sơ, họ gửi yêu cầu, HR so sánh giá trị cũ và mới rồi mới duyệt.

Căn cước, số tài khoản và lương được mã hóa trước khi lưu. Mỗi lần có người bấm xem, hệ thống đều ghi lại.

**Chuyển ý:** Để biết ai là quản lý của ai, hệ thống cần cơ cấu tổ chức.

**Nếu thầy hỏi "Sao quản trị viên không xem được lương?":** Dạ, quản trị viên lo phần hệ thống, không làm nghiệp vụ nhân sự. Nhóm em chỉ cấp đúng quyền cần cho công việc.

**Nếu thầy hỏi "Lỗi 409 là gì?":** Dạ, hai người HR cùng mở một hồ sơ, người lưu sau sẽ được báo là dữ liệu đã thay đổi và phải tải lại. Nhờ vậy họ không ghi đè lên nhau.

---

## Slide 7 – Use case 2: Cơ cấu tổ chức

**Lời nói:**

**Use case thứ hai cho biết mỗi người thuộc đơn vị nào và do ai quản lý, nhờ đó đơn nghỉ luôn đến đúng người duyệt.**

*(Chỉ vào cây bên trái ảnh.)* Công ty được chia thành trung tâm, phòng và nhóm. Mỗi nhân viên có đúng một quản lý trực tiếp, trừ giám đốc điều hành.

Khi có người chuyển phòng, HR chọn đơn vị mới, quản lý mới và ngày hiệu lực. Đến ngày đó hệ thống tự cập nhật, HR không phải nhớ để sửa tay.

**Chuyển ý:** Khi đã biết ai quản lý ai, em xin sang luồng chính là nghỉ phép.

**Nếu thầy hỏi "Ai chạy việc tự cập nhật?":** Dạ, một tiến trình chạy nền gọi là worker. Cứ 5 phút nó kiểm tra một lần, tới ngày hiệu lực thì áp dụng.

**Nếu thầy hỏi "Đây có phải ảnh chụp ứng dụng không?":** Dạ, ảnh ở slide 7, 10 và 12 là bản thiết kế giao diện. Ứng dụng thật nhóm em sẽ cho xem ở phần demo.

---

## Slide 8 – Use case 3 và 4: Bốn bước của một đơn nghỉ

**Lời nói:**

**Đây là luồng cốt lõi của hệ thống. Một đơn nghỉ đi qua bốn bước.**

*(Chỉ lần lượt từng ô.)* Bước một, nhân viên xem số ngày phép còn lại rồi gửi đơn. Hệ thống giữ chỗ số ngày đó để không bị dùng hai lần. Bước hai, quản lý trực tiếp hoặc người duyệt thay ra quyết định. Bước ba, hệ thống gửi email thông báo. Bước bốn, sau khi kỳ nghỉ kết thúc, HR hoàn tất đơn và ngày phép mới chính thức bị trừ.

Nhóm em xử lý thêm ba tình huống dễ lỗi. Nếu một người gửi hai đơn cùng lúc, cơ sở dữ liệu khóa số dư lại để không vượt quỹ phép. Nếu mạng chậm khiến đơn bị gửi lặp, hệ thống nhận ra và không tạo đơn thứ hai. Và mỗi yêu cầu có một mã theo dõi, giúp nhóm em lần được từ lúc bấm nút đến lúc email đi.

**Chuyển ý:** Vậy một đơn có thể ở những trạng thái nào?

**Nếu thầy hỏi "Email lỗi thì sao?":** Dạ, đơn và thông báo cần gửi được lưu trong cùng một lần ghi vào cơ sở dữ liệu. Nếu phần gửi email bị hỏng, thông báo vẫn nằm đó và được gửi lại sau. Email có thể đến muộn, nhưng đơn không bị mất.

---

## Slide 9 – Use case 3 và 4: Sơ đồ trạng thái

**Lời nói:**

*(Chỉ theo hàng trên từ trái sang phải.)* **Đơn mới gửi ở trạng thái SUBMITTED. Quản lý duyệt thì sang APPROVED, và HR hoàn tất sau khi nghỉ xong thì sang COMPLETED.** Riêng đơn thai sản, hoặc nghỉ không lương trên 3 ngày, phải qua thêm bước chờ HR duyệt là PENDING_HR.

*(Chỉ vào ô REJECTED.)* Quản lý hoặc HR đều có thể từ chối đơn.

*(Chỉ xuống ô CANCELLED.)* Khi đơn còn chờ duyệt, nhân viên tự hủy được. Khi đơn đã duyệt, nhân viên chỉ gửi được đề nghị hủy, và phải có quản lý hoặc HR xác nhận. Nếu người xác nhận không đồng ý, đơn vẫn giữ nguyên.

Hệ thống chặn các thao tác sai trình tự, ví dụ không thể hoàn tất một đơn chưa được duyệt.

**Chuyển ý:** Phần nghỉ phép có nhiều quy định, nên nhân viên cần chỗ để tra cứu.

**Nếu thầy hỏi "Ai được xác nhận hủy?":** Dạ, bình thường là quản lý, người duyệt thay hoặc HR. Nếu đơn đã qua HR duyệt, hoặc là đơn của CEO, thì chỉ HR được xác nhận.

**Nếu thầy hỏi "Nhân viên nghỉ việc thì đơn ra sao?":** Dạ, hệ thống tự hủy các đơn còn chờ duyệt, và các đơn đã duyệt có ngày bắt đầu sau ngày làm việc cuối cùng.

**Nếu thầy hỏi "Đơn của CEO thì ai duyệt?":** Dạ, HR duyệt, vì CEO không có quản lý trực tiếp.

**Nếu thầy hỏi "Quản lý vắng mặt thì ai duyệt?":** Dạ, HR chỉ định một người duyệt thay trong thời gian quản lý vắng mặt.

---

## Slide 10 – Use case 5: Kho tài liệu

**Lời nói:**

**HR đăng chính sách lên một kho chung, và nhân viên tự tra cứu thay vì phải hỏi HR.**

Khi đăng tài liệu, HR chọn ai được xem: toàn công ty, một phòng ban, hoặc một vai trò. *(Chỉ vào cột Phạm vi xem.)* Người ngoài phạm vi sẽ không thấy tài liệu đó, kể cả khi biết đường dẫn.

Khi chính sách thay đổi, HR đăng phiên bản mới, còn bản cũ vẫn được giữ lại để đối chiếu.

**Chuyển ý:** Kho tài liệu này cũng là nguồn dữ liệu cho trợ lý AI.

---

## Slide 11 – Use case 6: Trợ lý AI

**Lời nói:**

Thay vì tự đọc cả tài liệu, nhân viên có thể hỏi bằng câu bình thường, ví dụ "Cưới vợ được nghỉ mấy ngày?".

**Trợ lý dùng kỹ thuật RAG, nghĩa là tìm đoạn tài liệu liên quan trước, rồi mới để AI viết câu trả lời dựa trên đoạn đó.** Quá trình này chia làm hai giai đoạn.

*(Chỉ hàng trên.)* Giai đoạn một chạy khi HR đăng tài liệu. Hệ thống đọc chữ trong tệp, cắt thành các đoạn ngắn, đổi mỗi đoạn thành một dãy số thể hiện ý nghĩa, rồi lưu lại. Việc này giống như lập mục lục cho một cuốn sách.

*(Chỉ hàng dưới.)* Giai đoạn hai chạy khi nhân viên hỏi. Hệ thống che thông tin cá nhân trong câu hỏi, rồi tìm theo cả ý nghĩa lẫn từ khóa, và chỉ tìm trong tài liệu người đó được xem. Sau đó hệ thống giữ lại tối đa 6 đoạn và đưa cho DeepSeek viết câu trả lời kèm trích dẫn.

Nếu tài liệu không có đáp án, trợ lý nói là không tìm thấy, chứ không đoán.

**Chuyển ý:** Use case cuối cùng giúp doanh nghiệp biết ai đã làm gì trong hệ thống.

**Nếu thầy hỏi "Vì sao phải tìm bằng cả hai cách?":** Dạ, nhân viên hỏi "nghỉ cưới" nhưng tài liệu lại viết "kết hôn". Tìm theo từ khóa sẽ trượt, còn tìm theo nghĩa thì ra. Ngược lại, từ khóa tốt hơn khi cần khớp đúng tên hoặc mã.

**Nếu thầy hỏi "AI có trả lời sai không?":** Dạ, vẫn có thể. Cách làm này giảm việc AI bịa chứ không loại bỏ hẳn. Vì vậy câu trả lời luôn có trích dẫn để người hỏi mở ra kiểm tra. Nhóm em đã soạn bộ 30 câu hỏi để chấm, nhưng chưa chấm chính thức.

**Nếu thầy hỏi "Dữ liệu có bị gửi ra ngoài không?":** Dạ, có một phần: câu hỏi và tối đa 6 đoạn tài liệu được gửi tới nhà cung cấp AI. Số điện thoại, email và các dãy số dài như căn cước trong câu hỏi được che trước khi gửi.

---

## Slide 12 – Use case 7: Lịch sử thao tác

**Lời nói:**

**Mỗi thao tác quan trọng đều tự động để lại một bản ghi: ai làm, làm gì, với đối tượng nào và vào lúc nào.**

*(Chỉ vào dòng VIEW_SENSITIVE trong ảnh.)* Ví dụ dòng này cho biết một nhân viên HR đã xem lương của nhân viên khác. Nhật ký chỉ ghi là có xem, không ghi con số lương.

Nhật ký chỉ được thêm mới. Nếu có người chạy lệnh sửa hoặc xóa, cơ sở dữ liệu sẽ chặn lại.

**Chuyển ý:** Em vừa trình bày xong phần nghiệp vụ. Tiếp theo là cách nhóm em thiết kế hệ thống.

---

## Slide 13 – Kiến trúc phần mềm

**Lời nói:**

**Nhóm em chọn kiến trúc modular monolith, tức là một ứng dụng duy nhất nhưng bên trong chia thành các module rõ ràng.** *(Chỉ vào khung backend.)*

Lý do chính nằm ở nghiệp vụ nghỉ phép. Khi duyệt một đơn, hệ thống phải cập nhật đơn, số dư phép và nhật ký cùng lúc. Nếu một phần lỗi thì tất cả phải được hoàn tác. Trong một ứng dụng, việc này chỉ cần một giao dịch cơ sở dữ liệu.

*(Chỉ sang khung bên phải.)* Nhóm em chỉ tách hai phần thành service riêng, là gửi thông báo và trợ lý AI. Hai phần này phụ thuộc dịch vụ bên ngoài, và trợ lý AI cần nhiều bộ nhớ. Tách ra thì khi chúng lỗi, phần nghỉ phép vẫn chạy.

*(Chỉ vào Outbox và Queue.)* Backend không gọi thẳng sang phần gửi email. Nó ghi việc cần làm vào bảng Outbox, rồi chuyển qua hàng đợi. Nhờ vậy, thông báo không bị mất khi bên nhận đang hỏng.

**Chuyển ý:** Vì hệ thống chứa dữ liệu nhân sự, em xin nói kỹ hơn về bảo mật.

**Nếu thầy hỏi "Sao không dùng microservices?":** Dạ, vì ba lý do.
1. Duyệt đơn cần đơn, số dư và nhật ký đúng cùng lúc. Nếu tách ra, nhóm phải tự viết bước bù khi lỗi giữa chừng, dễ sai số dư.
2. Nhóm chỉ có 4 người, vận hành nhiều service là quá sức.
3. Tải cao điểm ước tính chỉ khoảng 10 yêu cầu mỗi giây, chưa cần tăng máy riêng cho từng phần.

**Nếu thầy hỏi "Sao không dùng monolith thường?":** Dạ, monolith thường cũng có giao dịch đơn giản, nhưng code dễ dính vào nhau. Nhờ chia module từ đầu, nhóm em đã tách được thông báo và trợ lý AI mà không phải viết lại phần lõi.

**Nếu thầy hỏi "Ranh giới module có thật sự rõ không?":** Dạ, chưa hoàn toàn. Vẫn còn vài câu truy vấn đọc hoặc ghi sang vùng dữ liệu của module khác. Nếu muốn tách thêm service, nhóm em phải thay các chỗ đó trước.

---

## Slide 14 – Bảo mật

**Lời nói:**

**Nhóm em bảo vệ dữ liệu theo nhiều lớp, để một lớp bị vượt qua thì vẫn còn lớp khác.**

Lớp đầu tiên là đăng nhập. Ứng dụng không tự giữ mật khẩu mà giao cho dịch vụ định danh riêng. HR và quản trị viên phải xác thực hai lớp.

Lớp thứ hai là phân quyền. Hệ thống kiểm tra vai trò, kiểm tra quan hệ quản lý, rồi lọc dữ liệu ngay trong câu truy vấn. Nếu chỉ ẩn nút trên giao diện thì chưa đủ, nên API cũng tự chặn.

Lớp thứ ba là mã hóa. Nếu có người lấy được bản sao cơ sở dữ liệu, họ vẫn không đọc được căn cước và lương.

Ngoài ra, hệ thống ghi nhật ký, tự hết phiên sau 30 phút không hoạt động, và giới hạn số yêu cầu mỗi phút của từng người.

**Chuyển ý:** Tiếp theo, em xin trình bày hệ thống này chạy trên đám mây như thế nào.

**Nếu thầy hỏi "STRIDE là gì?":** Dạ, đó là cách phân loại mối đe dọa thành sáu nhóm: giả mạo danh tính, sửa đổi dữ liệu, chối bỏ hành vi, lộ thông tin, làm ngừng dịch vụ và chiếm quyền cao hơn.

**Nếu thầy hỏi "27 API là toàn bộ hệ thống à?":** Dạ không. 27 là số API lúc nhóm lập bảng phân quyền lần đầu, ở tuần 9. Hiện hệ thống có hơn 80 thao tác API, và bảng đã được bổ sung theo từng use case.

**Nếu thầy hỏi "Còn điểm yếu nào?":** Dạ, trong lần đo ngày 10/12, trang web trên staging còn thiếu các tiêu đề bảo mật để trình duyệt chặn mã lạ. Phần này ở API và bản chạy local thì đã có. CloudFront cũng còn chấp nhận phiên bản mã hóa cũ, vì nhóm em chưa có tên miền riêng.

---

## Slide 15 – Môi trường staging trên AWS

**Lời nói:**

**Đây là môi trường staging trên AWS, đặt tại Singapore.** *(Chỉ theo mũi tên từ trái sang phải.)*

Người dùng truy cập qua CloudFront. Trang web được lấy từ S3, còn yêu cầu API đi qua bộ cân bằng tải vào bên trong.

*(Chỉ vào vùng Private subnet.)* API, worker, thông báo và trợ lý AI chạy dưới dạng container trên ECS Fargate, nên nhóm em không phải tự quản lý máy chủ. Các container và cơ sở dữ liệu nằm trong mạng riêng, không mở trực tiếp ra Internet.

*(Chỉ vào cột bên phải.)* Phần còn lại dùng dịch vụ có sẵn của AWS: SQS làm hàng đợi, SES gửi email, KMS quản lý khóa mã hóa, CloudWatch theo dõi hệ thống.

*(Chỉ vào các ô viền đỏ.)* Các ô viền đỏ là phần nhóm em đề xuất nhưng chưa triển khai, chủ yếu để giữ ngân sách dưới 50 đô la mỗi tháng.

**Chuyển ý:** Hệ thống chạy thực tế ra sao, em xin trình bày bằng số đo.

---

## Slide 16 – Số liệu: Khả năng chịu tải

**Lời nói:**

**Hệ thống chịu được khoảng 82 yêu cầu mỗi giây, gấp khoảng 8 lần mức cao điểm nhóm em ước tính.**

*(Chỉ vào ba ô bên trái.)* Với 2.000 nhân viên, nhóm em ước tính có 1.200 người dùng mỗi ngày và khoảng 40.000 yêu cầu. Giờ cao điểm vào khoảng 10 yêu cầu mỗi giây.

*(Chỉ vào biểu đồ.)* Nhóm em thiết kế cho 50 yêu cầu mỗi giây. Khi chạy ở mức này trong 15 phút, máy chủ không báo lỗi hệ thống nào. Khi tăng dần tải, hệ thống bắt đầu quá tải ở khoảng 82 yêu cầu mỗi giây.

Mục tiêu tăng gấp 5 lần thì nhóm em chưa đạt, vì hệ thống chưa kịp tự thêm máy chủ.

**Chuyển ý:** Ở mức tải thiết kế, hệ thống phản hồi nhanh đến đâu?

**Nếu thầy hỏi "Có thật là không có lỗi nào không?":** Dạ, 0 là số lỗi do máy chủ API. Công cụ đo ghi nhận 3,43% yêu cầu không thành công, gần như toàn bộ là do tài khoản thử đã hết ngày phép nên hệ thống từ chối đúng quy tắc. Bỏ các lượt đó, tỉ lệ lỗi còn 0,02%, trong đó có 2 lỗi ở CloudFront.

**Nếu thầy hỏi "Sao chưa đạt mức gấp 5?":** Dạ, hệ thống chỉ thêm máy chủ khi CPU vượt 70% liên tục trong 3 phút, còn bài đo tăng tải sau mỗi 2 phút. Cơ sở dữ liệu lúc đó mới dùng khoảng 31% CPU, nên điểm nghẽn là API. Nhóm em cần đo lại với nhiều máy chủ API hơn.

---

## Slide 17 – Số liệu: Thời gian phản hồi

**Lời nói:**

**Các thao tác chính đều nhanh hơn ngưỡng nhóm em đặt ra.**

*(Chỉ vào các cột xanh.)* 95% yêu cầu đọc dữ liệu xong trong 48 mili giây, và 95% yêu cầu ghi xong trong 164 mili giây, tính tại máy chủ. Tìm đồng nghiệp từ Việt Nam mất chưa đến nửa giây. Tra cứu trên 3,75 triệu bản ghi nhật ký, tương đương 3 năm dữ liệu, cũng chưa đến nửa giây.

**Chuyển ý:** Nhanh là chưa đủ, hệ thống còn phải phục hồi được khi có sự cố.

**Nếu thầy hỏi "Bốn số này đo ở cùng một nơi không?":** Dạ không. Ba số đầu đo trên staging ngày 7/12. Riêng phần tra cứu nhật ký đo trên máy của nhóm ngày 2/12, vì nhóm không đưa 3,75 triệu bản ghi thử lên staging.

**Nếu thầy hỏi "Người dùng ở Việt Nam thấy nhanh như vậy không?":** Dạ, chậm hơn. Tính cả đường truyền tới Singapore thì đọc mất 435 và ghi mất 554 mili giây.

**Nếu thầy hỏi "Trợ lý AI trả lời mất bao lâu?":** Dạ, nhóm em chưa đo chính thức. Hệ thống chỉ đặt giới hạn 10 giây, quá thời gian đó thì trả về liên kết tài liệu.

---

## Slide 18 – Số liệu: Phục hồi, kiểm thử và chi phí

**Lời nói:**

**Nhóm em chủ động gây lỗi trên staging để xem hệ thống phục hồi thế nào.**

*(Chỉ lần lượt các hàng.)* Khi tắt một trong hai máy chủ API, hệ thống thay máy mới sau 49 giây. Khôi phục cơ sở dữ liệu mất 28 phút, và chỉ có thể mất khoảng 6 phút dữ liệu gần nhất.

*(Chỉ vào hàng "Chưa đạt".)* Điểm chưa đạt là tỉ lệ lỗi trong lúc thay máy. Một máy còn lại phải gánh toàn bộ tải nên có 7,46% yêu cầu bị lỗi.

Về kiểm thử, hệ thống đáp ứng đầy đủ 286 trên 310 tiêu chí. Chi phí AWS trong tuần đầu tháng 12 là 22,58 đô la, trên ngân sách 50 đô la một tháng.

**Chuyển ý:** Cuối cùng, em xin tổng kết kết quả và những hạn chế.

**Nếu thầy hỏi "24 tiêu chí còn lại thì sao?":** Dạ, 12 tiêu chí đã đạt trên máy của nhóm nhưng còn chờ cấu hình trên staging. 6 tiêu chí chưa đạt hoặc chưa có bằng chứng. 6 tiêu chí được cắt khỏi phạm vi.

**Nếu thầy hỏi "Chi phí cả tháng là bao nhiêu?":** Dạ, nếu bật liên tục cả tháng thì khoảng 94 đô la, vượt ngân sách. Vì vậy nhóm em chỉ bật staging khi đo và khi demo.

---

## Slide 19 – Kết quả và hạn chế

**Lời nói:**

**Nhóm em đã triển khai cả bảy use case lên staging,** kèm bộ tài liệu yêu cầu, thiết kế, 20 quyết định kiến trúc và hướng dẫn vận hành.

Nhóm em cũng xin nói thẳng những điểm còn hạn chế. Về hạ tầng, cơ sở dữ liệu mới chạy ở một vùng, nên vùng đó gặp sự cố thì hệ thống phải dừng. Dịch vụ email còn ở chế độ thử nghiệm, chỉ gửi được tới địa chỉ đã xác minh. Về chức năng, trợ lý AI chưa nhớ được các câu hỏi trước, và chưa được chấm điểm chính thức. Về bảo mật, người nắm quyền cao nhất của cơ sở dữ liệu vẫn có thể tắt cơ chế bảo vệ nhật ký.

Đây cũng là các việc nhóm em sẽ làm tiếp: chạy ở nhiều vùng, thêm tường lửa ứng dụng web, tách quyền quản lý nhật ký và kết nối với hệ thống tính lương.

**Chuyển ý:** Sau đây, nhóm em xin demo trực tiếp.

---

## Slide 20 – Demo trực tiếp

**Lời nói:**

**Nhóm em sẽ đi trọn một đơn nghỉ: tạo đơn, duyệt đơn, xem email, xem dấu vết của yêu cầu, hoàn tất đơn, rồi tra lại trong lịch sử thao tác.**

*(Chuyển sang trình duyệt. Các bước bấm chi tiết nằm trong [kich-ban-demo.md](kich-ban-demo.md).)*

**Cần chuẩn bị trước:**

- Staging đã được bật lại sáng 25/12. Trước giờ demo, mở thử trang web và đăng nhập một lần. Nếu staging đã bị tắt, cần khoảng 15 phút để bật lại.
- Hệ thống chỉ cho hoàn tất đơn **sau ngày kết thúc nghỉ**. Đơn vừa tạo cho những ngày sắp tới sẽ không hoàn tất được ngay, nên cần có sẵn một đơn đã duyệt và đã qua ngày nghỉ.
- Muốn cho thầy xem email thật, phải dùng tài khoản nhân viên có email đã xác minh.

**Nếu staging gặp lỗi:** "Dạ, môi trường trên đám mây đang gặp sự cố, nhóm em xin chuyển sang bản chạy trên máy ạ." *(Mở `http://localhost:5173`.)*

---

## Slide 21 – Kết thúc

**Lời nói:**

**Nhóm em đã tập trung làm sâu một luồng nghiệp vụ, và bảo vệ dữ liệu ngay từ khâu thiết kế.**

Phần trình bày của nhóm em đến đây là hết. Em cảm ơn thầy và các bạn đã lắng nghe. Nhóm em sẵn sàng trả lời câu hỏi ạ.

---

## Từ khó cần nhớ nghĩa

| Từ | Nghĩa ngắn gọn |
|---|---|
| Modular monolith | Một ứng dụng duy nhất, bên trong chia thành các module tách bạch |
| Transaction (giao dịch) | Một nhóm thao tác cùng thành công hoặc cùng bị hủy |
| Outbox | Bảng trong cơ sở dữ liệu chứa các thông báo đang chờ gửi |
| Queue (hàng đợi) | Nơi giữ việc cần làm cho tới khi có bên nhận xử lý |
| Worker | Tiến trình chạy nền, làm việc theo lịch hoặc việc không cần người dùng chờ |
| RAG | Tìm tài liệu trước, rồi mới để AI viết câu trả lời dựa trên đó |
| Vector | Dãy số thể hiện ý nghĩa của một đoạn chữ |
| pgvector | Phần mở rộng của PostgreSQL, dùng để lưu và so sánh vector |
| Reciprocal Rank Fusion | Cách gộp hai danh sách kết quả, ưu tiên đoạn đứng hạng cao |
| Advisory lock | Khóa tạm trong cơ sở dữ liệu, để hai yêu cầu không sửa số dư cùng lúc |
| Idempotency-Key | Mã giúp hệ thống nhận ra một yêu cầu bị gửi lặp |
| Trigger | Đoạn lệnh tự chạy trong cơ sở dữ liệu, ở đây dùng để chặn sửa và xóa nhật ký |
| Staging | Môi trường chạy thử, giống thật, dùng để kiểm tra trước khi đưa vào sử dụng |
| Single-AZ và Multi-AZ | Chạy ở một vùng, và chạy ở nhiều vùng để dự phòng |

## Nguồn số liệu

Số đo tải, sự cố và khôi phục: [báo cáo đo NFR](../testing/nfr-measurement-report.md), [báo cáo tải staging](../testing/load-test-staging-report.md), [diễn tập lỗi](../testing/failure-drill-report.md).
Lý do kiến trúc: [ADR-01](../architecture/adr/ADR-01-modular-monolith.md), [ADR-15](../architecture/adr/ADR-15-service-extraction.md), [ADR-16](../architecture/adr/ADR-16-policy-assistant.md).
