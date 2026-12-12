# AI 직원 회의실 (안드로이드 앱)

Gemini, ChatGPT, Llama, DeepSeek, Qwen(무료)과 Claude(선택)가 직원처럼 각자 답하고, 서로 검토·반박한 뒤
의장 AI가 하나의 결론을 내는 앱입니다. 서버 없이 핸드폰이 각 AI에 직접 연결합니다.

## APK 받기
GitHub에 올리면 자동으로 APK가 만들어져 이 저장소의 **Releases → 최신 APK**에 올라갑니다 (약 5분).
핸드폰에서 그 페이지를 열고 `ai-staff-room.apk`를 눌러 설치하세요.
처음 설치할 때 "출처를 알 수 없는 앱 설치"를 허용해야 합니다.

## 처음 쓸 때 (무료)
앱을 열면 "AI 연결" 화면이 나옵니다. Claude 말고는 모두 결제 없이 쓸 수 있어요.
- **Google AI Studio** → Gemini: 구글 로그인 후 무료 키 복사·붙여넣기
- **Groq** → ChatGPT(OpenAI gpt-oss), Llama: 구글 로그인 후 무료 키 복사·붙여넣기
- **OpenRouter** → DeepSeek, Qwen: 로그인 버튼만 누르면 연결 (무료 모델 하루 50번)
- **Anthropic** → Claude: 유료 키 (선택)

무료 모델 이름이 바뀌거나 사라지면 앱이 비슷한 모델로 자동으로 바꿔서 다시 시도합니다.

## 플러그인·스킬 추가
`plugins` 폴더에 Claude 스킬 폴더(SKILL.md), ECC 같은 플러그인 묶음, 또는 JSON 플러그인을 넣고
GitHub에 올리면 새 APK에 들어갑니다. 켠 스킬은 모든 AI 직원이 함께 따릅니다.
