<?php

namespace Modules\Academic\Requests;

use Closure;
use Illuminate\Foundation\Http\FormRequest;

class UpdateQuestionBankItemRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'course_id' => ['sometimes', 'nullable', 'string'],
            'topic' => ['sometimes', 'nullable', 'string', 'max:100', 'not_regex:/,/'],
            'question_text' => ['sometimes', 'string'],
            'points' => ['sometimes', 'numeric', 'min:0'],
            'options' => [
                'sometimes',
                'array',
                'min:2',
                function (string $attribute, array $value, Closure $fail): void {
                    $correctCount = collect($value)->filter(fn ($option) => (bool) ($option['is_correct'] ?? false))->count();

                    if ($correctCount !== 1) {
                        $fail('Setiap soal harus memiliki tepat satu jawaban benar.');
                    }
                },
            ],
            'options.*.option_text' => ['required_with:options', 'string'],
            'options.*.is_correct' => ['required_with:options', 'boolean'],
            // true = dosen sudah memeriksa kunci jawaban (lihat AnswerKeyStatus).
            'answer_key_verified' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        // ?filter[topic]=a,b dipecah per koma oleh ListQuery, jadi kategori
        // berkoma tidak akan pernah bisa difilter.
        return ['topic.not_regex' => 'Kategori tidak boleh mengandung koma.'];
    }
}
