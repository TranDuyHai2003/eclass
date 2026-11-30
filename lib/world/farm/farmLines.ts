/**
 * Làng Bến Mây · F1.5 — lời thoại người làng (dữ liệu thuần, vi + en). Tính cách theo docs/ai-reviews/farm-map/LORE.md §4.
 * Chỉ tình bạn, không lãng mạn. Mỗi câu ngắn (hộp thoại 2–3 dòng trên điện thoại).
 *  greet: bóng chữ khi người chơi đi ngang (theo buổi) · intro: lần gặp đầu · talk[tầng]: chuyện hằng ngày theo tình bạn
 *  (tầng 0 = 0–1 tim, 1 = 2–3 tim, 2 = 4–5 tim) · topics: hỏi đáp có lựa chọn (mở theo số tim) · gift: phản ứng quà.
 */
import type { GiftTaste, NpcId } from "./farmNpc";

export type Line = { vi: string; en: string };
export type Topic = { min: number; ask: Line; replies: { you: Line; react: Line }[] };
export type NpcLines = {
  intro: Line;
  greet: { morning: Line[]; day: Line[]; evening: Line[] };
  talk: [Line[], Line[], Line[]];
  topics: Topic[];
  gift: Record<GiftTaste, Line>;
  giftAgain: Line;
  thanks: Line;
  bye: Line;
};

const L = (vi: string, en: string): Line => ({ vi, en });

export const LINES: Record<NpcId, NpcLines> = {
  lam: {
    intro: L("Ồ, em mới đến Bến Mây à? Cô là Lam, dong thuyền mây buôn hàng khắp các bến. Có rau cứ ghé sạp cô, giá cả sòng phẳng.", "Oh, a new face in Ben May! I'm Lam. I sail the cloud boats and trade at every pier. Bring your vegetables to my stall and I'll pay you a fair price."),
    greet: {
      morning: [L("Sớm nay chợ đông vui lắm!", "The market's busy this morning!"), L("Rau sớm được giá nhất.", "Early vegetables fetch the best price.")],
      day: [L("Ghé sạp cô xem, em!", "Need anything?"), L("Cà chua mùa này bán chạy lắm.", "Tomatoes are selling fast this season.")],
      evening: [L("Cô sắp dọn sạp rồi.", "I'm about to pack up the stall."), L("Chiều nay thuận gió, thuyền về êm.", "Nice breeze tonight. The boats will sail home smoothly.")],
    },
    talk: [
      [
        L("Qua biển mây có một bến chỉ bán chuông gió. Đêm xuống, tiếng chuông rơi leng keng như mưa.", "Past the sea of clouds there's a pier that sells only wind chimes. At night the whole place tinkles like rain."),
        L("Muốn được giá, em chăm rau lên đủ ba sao. Khách liếc là biết ngay.", "If you want a good price, grow three-star vegetables. Customers can tell right away."),
        L("Cô chẳng cò kè với trẻ con. Em mà mặc cả khéo, cô cũng nể.", "I don't haggle with kids. But if you haggle well, I'll respect that."),
      ],
      [
        L("Hồi cối gió còn quay, chợ Bến Mây họp đủ bốn mùa. Giờ hiếm thuyền ghé lắm.", "When the windmill still turned, Ben May's market ran in every season. Now the boats rarely stop."),
        L("Cùng một thứ rau, nhiều sạp bán là giá xuống ngay. Khéo thì trồng thứ chợ đang thiếu.", "You know, when everyone sells the same vegetable, the price drops. Clever farmers grow what people are missing."),
      ],
      [
        L("Nhờ em, sạp cô lúc nào cũng đầy rau tươi. Khách bến xa còn hỏi ai trồng đấy.", "Thanks to you, my stall is always full of fresh produce. Even far-off customers ask who grew it."),
        L("Chuyến buôn sau, cô kể khắp biển mây về tay làm vườn giỏi nhất Bến Mây. Là em đấy!", "Next time I travel far, I'll tell the whole sea of clouds about Ben May's best gardener."),
      ],
    ],
    topics: [
      {
        min: 0,
        ask: L("Cô đố em, mười củ cải một sao với sáu củ cải ba sao, bên nào bán được nhiều xu hơn?", "Quick question: ten one-star radishes or six three-star radishes. Which sells for more?"),
        replies: [
          { you: L("Mười củ một sao.", "Ten one-star radishes."), react: L("Chưa trúng! Mười củ một sao được 240 xu, sáu củ ba sao được 246 xu, lại tốn ít hạt hơn. Chăm kỹ mới có lời.", "Not quite! Ten one-stars make 240 coins, six three-stars make 246, and they need fewer seeds. Good care pays.") },
          { you: L("Sáu củ ba sao.", "Six three-star radishes."), react: L("Trúng! 246 xu so với 240 xu, mà chỉ tốn sáu hạt. Chăm kỹ mới có lời.", "Sharp! 246 coins against 240, and only six seeds. Good care pays.") },
        ],
      },
      {
        min: 2,
        ask: L("Nếu theo thuyền mây một chuyến, em muốn ghé bến nào?", "If you could ride a cloud boat once, where would you go?"),
        replies: [
          { you: L("Bến chuông gió!", "The wind chime pier!"), react: L("Hay! Cô đem về cho em một chiếc chuông con.", "Lovely! I'll bring you back a little chime.") },
          { you: L("Em ở lại làng ạ.", "I'd rather stay here."), react: L("Đúng người làm vườn rồi. Bén rễ ở đâu thì lòng ở đó.", "Ha, a true gardener. Your heart stays with your soil.") },
        ],
      },
    ],
    gift: {
      love: L("Cà chua chín mọng quá! Cô bày đầu sạp cho khách thấy ngay.", "Such ripe tomatoes! I'll put them right at the front of my stall."),
      like: L("Rau còn tươi rói, cảm ơn em!", "So fresh. Thank you!"),
      neutral: L("Cảm ơn em, cô nhận nhé.", "Thanks, I'll take it."),
      dislike: L("Ơ… món này cô bán cho ai đây?", "Oh... who am I supposed to sell this to?"),
    },
    giftAgain: L("Hôm nay em tặng cô rồi. Để dành mai nhé.", "You already gave me something today. Save it for tomorrow."),
    thanks: L("Đúng món cô cần! Phần em đây, sòng phẳng nhé.", "Exactly what I needed! Here's your share, fair and square."),
    bye: L("Đi cẩn thận, em!", "Take care!"),
  },
  thoc: {
    intro: L("Hừm. Cháu nhận mảnh ruộng bỏ hoang đấy à? Ta là Thóc. Đất chẳng biết nói dối. Chăm thì cây sống, bỏ mặc thì cây chết.", "Hmph. So you're the one who took the abandoned field? I'm Thoc. Soil doesn't lie. Tend it and plants live. Neglect it and they die."),
    greet: {
      morning: [L("Sờ đất đi. Khô thì tưới.", "Touch the soil first. If it's dry, water it."), L("Sương sớm chẳng đủ cho cây.", "Morning dew isn't enough for crops.")],
      day: [L("Nắng gắt. Đất mau khô.", "Strong sun. The soil dries fast."), L("Cuốc sâu một chút, rễ mới chắc.", "Dig a bit deeper. Roots grow stronger.")],
      evening: [L("Tối rồi. Về nghỉ lấy sức.", "It's late. Go rest and get your strength back."), L("Mai ra thăm ruộng sớm.", "Visit your field early tomorrow.")],
    },
    talk: [
      [
        L("Cây héo, tưới ngay còn cứu được. Cây nhớ đấy, vẫn mất một sao.", "A wilting plant can still be saved if you water it right away. But it remembers. It loses a star."),
        L("Cây chết chớ vứt. Nhổ lên ủ phân, vụ sau đất màu mỡ hơn.", "Don't throw dead plants away. Pull them up for compost. The next crop will grow in richer soil."),
        L("Xem lịch rồi hẵng gieo. Sắp hết mùa mà gieo giống chậm chín thì mất cả hạt lẫn công.", "Check the calendar before you plant. Sow a slow crop at the end of a season and you'll lose both the seeds and the work."),
      ],
      [
        L("Ta làm ruộng này năm mươi mùa rồi. Hồi cối còn quay, nước về đều như hơi thở.", "I've farmed here for fifty seasons. Back when the windmill turned, water came as steady as breathing."),
        L("Cháu chăm hơn ta tưởng. Nghe khen cũng đừng quên tưới.", "You work harder than I expected. Don't let praise make you forget to water, you hear?"),
      ],
      [
        L("Ruộng cháu giờ xanh nhất làng. Ta già rồi. Có người nối nghề, ta mừng.", "Your field is the greenest in the village now. I'm old, and glad someone will carry on the work."),
        L("Hội thi bí ngô mùa thu, ta tin cháu đoạt giải. Khi ấy, sang ăn với ta một bữa cơm mới.", "At the autumn pumpkin contest, I bet you'll win. Not with money. I'm betting a bowl of new rice."),
      ],
    ],
    topics: [
      {
        min: 0,
        ask: L("Ta hỏi cháu, tưới một lần thì đất ẩm được bao lâu?", "Let me ask you: how long does soil stay moist after one watering?"),
        replies: [
          { you: L("Một ngày ạ.", "One day."), react: L("Đúng. Chừng hai mươi bốn giờ. Vậy nên ngày nào cũng phải thăm ruộng.", "Right. About twenty-four hours. That's why you must visit every day.") },
          { you: L("Cả tuần ạ.", "A whole week."), react: L("Sai. Có một ngày thôi. Tưởng thế thì cả ruộng khô queo.", "Wrong. Only one day. Believe that and your whole field will dry up.") },
        ],
      },
      {
        min: 1,
        ask: L("Thiếu nước bao lâu thì cây héo, bao lâu thì chết, cháu nhớ chứ?", "Do you remember how long a dry plant takes to wilt, and to die?"),
        replies: [
          { you: L("Một ngày héo, hai ngày chết.", "One day to wilt, two days to die."), react: L("Khá. Nhớ lấy mà giữ cây.", "Good. Keep that in mind and your crops will live.") },
          { you: L("Cây không chết đâu ạ.", "Plants don't die."), react: L("Ai bảo cháu thế? Cây cần nước như người cần cơm.", "Who told you that? Every plant needs water, the way people need rice.") },
        ],
      },
    ],
    gift: {
      love: L("Bắp cải chắc tay… Cháu trồng khá đấy. Ta nhận.", "A cabbage this firm... You grew it well. I'll take it."),
      like: L("Được đấy. Cảm ơn cháu.", "Good, good. Thank you."),
      neutral: L("Ừ. Ta cảm ơn.", "Mm. Thanks."),
      dislike: L("Món này… cháu giữ mà dùng thì hơn.", "This... you'd better keep it for yourself."),
    },
    giftAgain: L("Nay cháu cho ta rồi. Mai hẵng tính.", "You already gave me something today. Tomorrow, then."),
    thanks: L("Được việc đấy. Đây, phần cháu.", "You got it done. Here, this is yours."),
    bye: L("Về đi. Nhớ tưới.", "Off you go. Remember to water."),
  },
  gao: {
    intro: L("A! Anh chị mới tới làng hả? Em là Gạo! Xó nào trong làng em cũng biết. Mình làm bạn nha!", "Hey! You're new, right? I'm Gao! I know every corner of this village. Let's be friends!"),
    greet: {
      morning: [L("Có dấu chân nè! Ra xem với em đi!", "I found footprints! Let's go look!"), L("Sáng nay ếch kêu ran cả ao!", "The frogs are singing at the pond!")],
      day: [L("Chơi đuổi bắt không?", "Wanna play tag?"), L("Em vừa thấy chuồn chuồn đỏ chót!", "I just saw a red dragonfly!")],
      evening: [L("Đèn lồng sáng rồi, đẹp ghê!", "The lanterns are on. So pretty!"), L("Em sắp phải chạy về ăn cơm rồi.", "I have to go home for dinner soon.")],
    },
    talk: [
      [
        L("Bà Gió bảo trong rừng có Rối Mùa. Em chưa thấy con nào, mà nghe sột soạt rồi đấy!", "Granny Ngan says there are Season Tangles in the forest. I haven't seen one yet, but I've heard rustling!"),
        L("Cà chua chín ngon nhất! Hái ăn ngay ngoài ruộng ấy!", "Ripe tomatoes are the best! Eat them right in the field."),
        L("Em đếm mười ba con cá dưới ao. Hay mười bốn? Chúng cứ bơi loạn cả lên!", "I counted thirteen fish in the pond. Or fourteen. They keep swimming around!"),
      ],
      [
        L("Chú Tùng hứa làm cho em một chiếc thuyền gỗ con. Phải đợi chú làm xong cầu cơ.", "Uncle Tung promised to make me a little wooden boat. But only after he finishes the bridge."),
        L("Anh chị thấy chưa? Hoa trên đồi xoắn như vỏ ốc sên ấy. Em đếm cánh, toàn ra số lạ hoắc!", "Did you know the flowers on the hill grow in spirals like snail shells? When I count the petals, I get funny numbers."),
      ],
      [
        L("Anh chị là bạn thân nhất của em! Em dẫn anh chị tới chỗ bí mật nhé… Ơ khoan, để mùa sau!", "You're my best friend! I'll show you my secret spot... wait, not yet. Next season!"),
        L("Lớn lên em trồng một vườn cà chua to bằng vườn anh chị!", "When I grow up, I'll have a tomato garden as big as yours."),
      ],
    ],
    topics: [
      {
        min: 0,
        ask: L("Đố anh chị, đêm ở làng mình con gì sáng nhất?", "Riddle! What shines the brightest at night in our village?"),
        replies: [
          { you: L("Đom đóm!", "Fireflies!"), react: L("Gần trúng! Đèn lồng sân chợ còn sáng hơn kia. Hì hì!", "Close! But the lanterns in the square are even brighter. Hehe!") },
          { you: L("Mặt trăng!", "The moon!"), react: L("Trăng đâu phải con gì! Cơ mà… ừ, sáng thật.", "The moon isn't an animal! But... yeah, it is bright.") },
        ],
      },
      {
        min: 2,
        ask: L("Được nuôi một con thú, anh chị chọn con gì?", "If you could have a pet, what would you pick?"),
        replies: [
          { you: L("Một chú thỏ.", "A bunny."), react: L("Em cũng mê thỏ! Nghe bảo trong rừng có Thỏ Ủ Tuyết đấy!", "I love bunnies too! They say there's a Snow-Hugging Rabbit in the forest.") },
          { you: L("Một chú chó.", "A dog."), react: L("Chó giữ vườn cừ lắm! Chim hết dám sà xuống mổ hạt!", "Dogs are great guards. Birds won't dare peck your seeds!") },
        ],
      },
    ],
    gift: {
      love: L("Cà chua! Em mê nhất trên đời! Cảm ơn anh chị!", "Tomatoes! My favorite thing in the whole world! Thank you!"),
      like: L("Thích quá! Em cảm ơn!", "Cool, thanks!"),
      neutral: L("Ơ, của em hả? Cảm ơn ạ!", "Oh, for me? Thanks."),
      dislike: L("Bắp cải hả… Em chẳng thích lắm.", "Cabbage... I don't really like it."),
    },
    giftAgain: L("Hôm nay anh chị tặng em rồi mà! Mẹ dặn em đừng nhận nhiều quá.", "You already gave me something today! Mom says I shouldn't take too much."),
    thanks: L("Anh chị giỏi ghê! Cái này em cho anh chị nè!", "You're amazing! Here, this is for you!"),
    bye: L("Mai chơi tiếp nha!", "Let's play again tomorrow!"),
  },
  tung: {
    intro: L("Chú là Tùng. Làm nghề mộc. Cầu Gom Gỗ phía tây gãy rồi, chú tính dựng lại. Kiếm được gỗ thì nhớ chú.", "I'm Tung, the carpenter. The Gathering Bridge to the west is broken, and I mean to rebuild it. Keep me in mind if you find wood."),
    greet: {
      morning: [L("Sớm ra, gỗ còn thơm nhựa.", "Wood smells of sap this early."), L("Ừ, chào cháu.", "Yeah, morning.")],
      day: [L("Đưa chú xem. Gỗ thơm đấy.", "Let me see. Nice-smelling wood."), L("Lùi ra, dăm gỗ bay đấy.", "Stand back. Wood chips fly.")],
      evening: [L("Xong việc rồi. Nghỉ tay chút.", "Done for the day. Time to rest a bit."), L("Mai lại bào tiếp.", "More planing tomorrow.")],
    },
    talk: [
      [
        L("Cầu cũ nối làng với Rừng Lặng. Cầu gãy. Muốn sang rừng thì lội.", "The old bridge linked the village to the Silent Forest. Now that it's broken, you have to wade across."),
        L("Gõ thử là biết gỗ tốt. Đanh, chẳng bộp.", "You can tell good wood by knocking. It sounds solid, not hollow."),
      ],
      [
        L("Mỗi người góp một thanh, cả làng dựng được cầu. Chú khắc tên từng người góp lên bia đá.", "If everyone in the village gives one plank, the bridge will rise. I'll carve each giver's name in stone."),
        L("Canh củ cải hầm xương là nhất. Chú nói thật.", "Radish soup with bone broth is the best. I mean it."),
      ],
      [
        L("Cháu chắc tay như thợ lâu năm. Rảnh ghé xưởng. Chú chỉ cách bào gỗ.", "You work as steadily as an old craftsman. Come by the workshop sometime and I'll teach you to plane wood."),
      ],
    ],
    topics: [
      {
        min: 0,
        ask: L("Một nhịp cầu dài 6 mét, mỗi thanh ván rộng 30 phân. Cần mấy thanh, cháu?", "One bridge span is 6 meters long, and each plank is 30 centimeters wide. How many planks?"),
        replies: [
          { you: L("Hai mươi thanh.", "Twenty planks."), react: L("Đúng. Sáu trăm chia ba mươi là hai mươi. Cháu làm thợ được đấy.", "Correct. Six hundred divided by thirty is twenty. You'd make a fine carpenter.") },
          { you: L("Mười hai thanh.", "Twelve planks."), react: L("Thiếu rồi. Đổi hết ra phân. Sáu trăm chia ba mươi là hai mươi.", "Too few. Convert everything to centimeters first: six hundred divided by thirty is twenty.") },
        ],
      },
    ],
    gift: {
      love: L("Củ cải! Tối chú nấu canh. Cảm ơn cháu.", "Radishes! I'll make soup tonight. Thanks."),
      like: L("Được. Chú nhận.", "Good. I'll take it."),
      neutral: L("Ừ. Cảm ơn.", "Mm, thanks."),
      dislike: L("Món này chú chẳng dùng tới.", "I won't have any use for this."),
    },
    giftAgain: L("Một ngày một lần thôi, cháu.", "Just once a day, kid."),
    thanks: L("Gọn đấy. Phần cháu đây.", "Clean work. Here's your share."),
    bye: L("Ừ, về nhé.", "Yeah, see you."),
  },
  gio: {
    intro: L("Gió đưa cháu ghé đây đấy. Bà là Ngân, trông đền gió phía đông. Cứ gọi bà Gió, cả làng gọi thế.", "The wind brought you here. I'm Ngan, keeper of the wind shrine in the east. Call me Granny Wind. Everyone does."),
    greet: {
      morning: [L("Gió sớm mát, cây ưa lắm.", "The morning breeze is cool. The plants love it."), L("Đố cháu, gió về trước hay mùa về trước?", "Tell me, does the wind come before the season, or after?")],
      day: [L("Cháu nghe chuông gió reo chứ?", "Do you hear the wind chimes?"), L("Mây còn cao, nắng còn lâu.", "The clouds are high today. More sunshine ahead.")],
      evening: [L("Đêm nay gió về với núi.", "Tonight the wind returns to the mountain."), L("Ngủ yên, cháu nhé.", "Sleep well, dear.")],
    },
    talk: [
      [
        L("Nhà bà là Nhà Vá Gió trên đồi bắc, đứng trên cà kheo cho gần gió. Cháu ơi, gió ghé hiên nhà, nghe chuông bà biết mùa qua lối nào.", "My home is the Wind-Mended House on the north hill, up on stilts to be closer to the wind. Dear child, when the wind comes to the porch, I hear the chimes and know which path the season took."),
        L("Bà nhớ lời người xưa «Cối quay, nước xuống. Nước xuống, mùa sang.» Cối đứng im, mùa cũng lạc nhịp.", "The old saying goes: 'The mill turns, the water flows. The water flows, the seasons change.' Now the mill stands still, and the seasons have lost their rhythm."),
        L("Ở Bến Mây, mùa dài bảy ngày. Canh ngày mà gieo, kẻo mùa sang lúc cây chưa chín.", "Each season in Ben May lasts seven days. Count the days before you sow, so the season doesn't catch your crops."),
      ],
      [
        L("Trên đỉnh núi, một mảnh Định lý mắc vào trục Bánh Xe Mùa. Bà già rồi, leo chẳng nổi nữa.", "A shard of a Theorem is stuck in the axle of the Season Wheel on the summit. I'm too old to climb up there now."),
        L("Cuối xuân, làng thả đèn ở bến. Đoán đúng quy luật màu đèn, bà kể chuyện cho nghe.", "At the end of spring we float lanterns from the pier. They follow a color pattern. Guess it right and I'll tell you a story."),
      ],
      [
        L("Cháu chăm ruộng đều như gió qua đồng. Bà tin một ngày cháu sẽ làm Bánh Xe quay lại.", "You tend your field as steadily as the wind. I believe one day you'll make the Wheel turn again."),
      ],
    ],
    topics: [
      {
        min: 0,
        ask: L("Đố cháu, gió về trước hay mùa về trước?", "Tell me, does the wind come before the season, or after?"),
        replies: [
          { you: L("Gió về trước ạ.", "The wind comes first."), react: L("Ừ. Gió đổi chiều là mùa sắp sang. Người làm ruộng trông gió mà đoán trời.", "Yes. When the wind changes direction, a new season is near. Farmers read the wind to guess the weather.") },
          { you: L("Mùa về trước ạ.", "The season comes first."), react: L("Cũng có lý. Mùa sang, gió theo chân. Như chuyện gà với trứng ấy, cháu à.", "That makes sense too. The season arrives and the wind follows. Like the chicken and the egg, heh.") },
        ],
      },
      {
        min: 2,
        ask: L("Xuân, Hạ, Thu, Đông rồi lại Xuân. Mùa thứ chín là mùa gì, cháu nhỉ?", "Spring, Summer, Autumn, Winter, then Spring again. What's the ninth season?"),
        replies: [
          { you: L("Xuân ạ.", "Spring."), react: L("Đúng rồi. Chín chia bốn dư một, lại về Xuân. Vòng mùa cứ thế quay.", "That's right! Nine divided by four leaves one, so it's Spring again. A circle keeps turning.") },
          { you: L("Thu ạ.", "Autumn."), react: L("Cháu đếm lại, bốn mùa một vòng. Chín chia bốn dư một, lại về Xuân.", "Count again: four seasons in a cycle. Nine divided by four leaves one, so it's Spring.") },
        ],
      },
    ],
    gift: {
      love: L("Phân ủ à? Cháu hiểu đất đấy. Cây tàn nuôi cây mới, vòng tuần hoàn cứ thế tiếp nối.", "Compost? You understand soil. What dies feeds what grows. That's the circle of seasons."),
      like: L("Rau mướt quá. Bà cảm ơn cháu.", "Lovely vegetables. Thank you, dear."),
      neutral: L("Bà xin nhận. Cảm ơn cháu.", "I'll accept this. Thank you."),
      dislike: L("Hạt giống nên gửi xuống đất, cháu à.", "Seeds belong in the soil, dear."),
    },
    giftAgain: L("Hôm nay đủ rồi. Mai gió lại về mà.", "That's enough for today. The wind will blow again tomorrow."),
    thanks: L("Cảm ơn cháu. Gió sẽ nhớ việc lành này.", "Thank you, dear. The wind will remember this kindness."),
    bye: L("Nương theo gió nhé.", "Go with the wind."),
  },
};

/** câu chọn của người chơi (nút trong hộp thoại) */
export const CHOICE = {
  chat: L("Trò chuyện", "Chat"),
  gift: L("Tặng quà", "Give a gift"),
  shop: L("Mua bán", "Trade"),
  bye: L("Tạm biệt", "Goodbye"),
  next: L("Tiếp", "Next"),
};
