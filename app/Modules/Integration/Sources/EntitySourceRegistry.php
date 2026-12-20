<?php

namespace Modules\Integration\Sources;

use InvalidArgumentException;

/** Daftar entitas internal yang dapat diintegrasikan (lihat docs/integrasi/03 §Entitas). */
final class EntitySourceRegistry
{
    /** @var array<string, class-string<EntitySource>> */
    public const SOURCES = [
        'student' => StudentSource::class,
        'student_registration' => StudentRegistrationSource::class,
        'curriculum' => CurriculumSource::class,
        'course' => CourseSource::class,
        'class_section' => ClassSectionSource::class,
        'class_lecturer' => ClassLecturerSource::class,
        'krs_item' => KrsParticipantSource::class,
        'grade' => GradeSource::class,
        'student_term_activity' => StudentTermActivitySource::class,
        'graduation' => GraduationSource::class,
        'lecturer' => LecturerSource::class,
        'lecturer_activity' => LecturerActivitySource::class,
        'lecturer_certification' => LecturerCertificationSource::class,
    ];

    public function has(string $entity): bool
    {
        return isset(self::SOURCES[$entity]);
    }

    public function get(string $entity): EntitySource
    {
        $class = self::SOURCES[$entity] ?? throw new InvalidArgumentException("Entitas '{$entity}' tidak dikenal.");

        return app($class);
    }

    /** @return array<int, array<string, mixed>> */
    public function describe(): array
    {
        return array_map(function (string $entity): array {
            $source = $this->get($entity);

            return ['entity' => $entity, 'label' => $source->label(), 'module' => $source->module(), 'filters' => $source->filters(), 'fields' => $source->fields()];
        }, array_keys(self::SOURCES));
    }
}
