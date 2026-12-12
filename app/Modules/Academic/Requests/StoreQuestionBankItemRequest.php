<?php

namespace Modules\Academic\Requests;

use Closure;
use Illuminate\Foundation\Http\FormRequest;

class StoreQuestionBankItemRequest extends FormRequest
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
            'course_id' => ['nullable', 'string'],
            'topic' => ['nullable', 'string', 'max:100', 'not_regex:/,/'],
            'question_text' => ['required', 'string'],
            'points' => ['nullable', 'numeric', 'min:0'],
            'options' => [
                'required',
                'array',
                'min:2',
                function (string $attribute, array $value, Closure $fail): void {
                    $correctCount = collect($value)->filter(fn ($option) => (bool) ($option['is_correct'] ?? false))->count();

                    if ($correctCount !== 1) {
                        $fail('Setiap soal harus memiliki tepat satu jawaban benar.');
                    }
                },
            ],
            'options.*.option_text' => ['required', 'string'],
            'options.*.is_correct' => ['required', 'boolean'],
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
